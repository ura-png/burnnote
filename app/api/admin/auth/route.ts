import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { recordAutonomousThreatStrike } from '@/app/actions';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  safeTimingCompare,
  signAdminSession,
  verifyAdminSession,
  verifyTotpCode,
} from '@/lib/crypto-server';

// Strict anti-bruteforce guard for admin login (5 attempts / 15 min per IP)
// Primary: Upstash Redis (persists across Vercel Serverless cold starts & instances)
// Fallback: In-memory Map only when Upstash is not configured
let adminAuthRatelimit: Ratelimit | null = null;
const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function getAdminAuthRatelimit(): Ratelimit | null {
  if (adminAuthRatelimit) return adminAuthRatelimit;
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || url.includes('your-redis') || url.includes('placeholder')) {
    return null;
  }
  try {
    const redis = new Redis({ url, token, retry: false });
    adminAuthRatelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(5, '15 m'),
      prefix: 'burnnote:rl:admin:auth',
      analytics: false,
      timeout: 800,
    });
    return adminAuthRatelimit;
  } catch {
    return null;
  }
}

async function checkAdminLoginLimit(ip: string): Promise<boolean> {
  const limiter = getAdminAuthRatelimit();
  if (limiter) {
    try {
      const { success } = await limiter.limit(`ip:${ip}`);
      return success;
    } catch {
      // Fall through to in-memory fallback on transient Redis failure
    }
  }

  const now = Date.now();
  const rec = adminLoginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    adminLoginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (rec.count >= 5) return false;
  rec.count += 1;
  return true;
}

const adminAuthSchema = z.object({
  email: z.string().trim().email().max(255).optional().or(z.literal('')),
  password: z.string().min(1).max(256).optional().or(z.literal('')),
  masterKey: z.string().min(1).max(256).optional().or(z.literal('')),
  totpCode: z.string().max(12).optional().or(z.literal('')),
});

function getRequestIp(req: NextRequest): string {
  return (
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

async function writeAdminAudit(
  adminId: string,
  action: string,
  ip: string,
  details: string,
  targetId?: string
) {
  if (!isSupabaseConfigured()) return;
  try {
    await supabaseAdmin.from('admin_audit_logs').insert({
      admin_id: adminId,
      action,
      target_id: targetId || null,
      ip_address: ip,
    });
  } catch {}
  try {
    await supabaseAdmin.from('security_logs').insert({
      ip_address: ip,
      action,
      details,
    });
  } catch {}
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415 }
    );
  }

  const ip = getRequestIp(req);

  // 1. Strict login rate limit (5 attempts / 15m via Upstash Redis)
  if (!(await checkAdminLoginLimit(ip))) {
    await recordAutonomousThreatStrike(ip, 'ADMIN_BREACH', true);
    await writeAdminAudit('anonymous', 'ADMIN_LOGIN_LOCKOUT', ip, `Admin login locked out & auto-banned IP ${ip} for 24h`);
    return NextResponse.json(
      { success: false, error: 'Забагато спроб входу. Вашу IP-адресу автоматично заблоковано системою захисту (429).' },
      { status: 429, headers: { 'Retry-After': '900', 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = adminAuthSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: 'Invalid credentials payload.' }, { status: 400 });
  }

  const { email, password, masterKey, totpCode } = parsed.data;
  const adminSecret = (process.env.ADMIN_SECRET_KEY || '').trim();
  const totpSecret = (process.env.ADMIN_TOTP_SECRET || '').trim();
  const allowedEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  // 2. Verify MFA TOTP if ADMIN_TOTP_SECRET is configured
  let mfaVerified = false;
  if (totpSecret) {
    if (!totpCode || !verifyTotpCode(totpSecret, totpCode)) {
      await writeAdminAudit(
        email || 'unknown',
        'ADMIN_MFA_FAILED',
        ip,
        `Invalid TOTP MFA code attempt from IP ${ip}`
      );
      return NextResponse.json(
        { success: false, mfaRequired: true, error: 'Невірний 6-значний код MFA (TOTP).' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    mfaVerified = true;
  }

  let authenticatedAdminId: string | null = null;
  let authenticatedEmail: string | null = null;

  // 3A. Primary Path: Supabase Auth + role === 'admin' check (Spec 5.1)
  if (email && password && isSupabaseConfigured()) {
    try {
      const { data: authData, error: authError } = await supabaseAdmin.auth.signInWithPassword({
        email: email.toLowerCase(),
        password,
      });

      if (!authError && authData?.user) {
        // Security: ONLY trust server-controlled app_metadata.role (never user_metadata, which is user-editable)
        const appRole = authData.user.app_metadata?.role ?? null;
        const isEmailAllowlisted = allowedEmails.includes(email.toLowerCase());

        if (appRole === 'admin' || isEmailAllowlisted) {
          authenticatedAdminId = authData.user.id;
          authenticatedEmail = authData.user.email || email.toLowerCase();
        }
      }
    } catch {}
  }

  // 3B. Secondary / Break-glass Path: Constant-time ADMIN_SECRET_KEY verification
  if (!authenticatedAdminId && masterKey && adminSecret) {
    if (safeTimingCompare(masterKey.trim(), adminSecret)) {
      authenticatedAdminId = 'root_admin';
      authenticatedEmail = email?.trim() || 'root@burnnote.security';
    }
  }

  if (!authenticatedAdminId || !authenticatedEmail) {
    await recordAutonomousThreatStrike(ip, 'RATE_LIMIT', false);
    await writeAdminAudit(
      email || 'anonymous',
      'UNAUTHORIZED_ADMIN_ATTEMPT',
      ip,
      `Failed admin authentication attempt from IP ${ip}`
    );
    return NextResponse.json(
      { success: false, error: 'Невірні облікові дані адміністратора або відсутня роль admin.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 4. Issue short-lived (2h) HttpOnly + Secure + SameSite=Strict signed session cookie
  const signedToken = signAdminSession({
    adminId: authenticatedAdminId,
    email: authenticatedEmail,
    mfaVerified,
    ip,
  });

  await writeAdminAudit(
    authenticatedAdminId,
    'ADMIN_LOGIN_SUCCESS',
    ip,
    `Admin ${authenticatedEmail} authenticated (MFA: ${mfaVerified ? 'TOTP' : 'Not Configured'}, 2h strict session).`
  );

  const response = NextResponse.json(
    {
      success: true,
      admin: {
        id: authenticatedAdminId,
        email: authenticatedEmail,
        role: 'admin',
        mfaVerified,
        expiresInSeconds: ADMIN_SESSION_TTL_SECONDS,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );

  response.cookies.set(ADMIN_SESSION_COOKIE, signedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });

  // Clean up any legacy token cookie if present
  response.cookies.delete('burnnote_admin_token');

  return response;
}

/**
 * Lightweight session check for admin-only UI toggle (verifies HttpOnly signed cookie
 * or active Supabase Auth session with verified admin role).
 * Returns `{ authenticated: false }` for non-admins; leaks no secrets or metadata.
 */
export async function GET(req: NextRequest) {
  const noStoreHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifyAdminSession(token);
  if (session && session.role === 'admin') {
    return NextResponse.json({ authenticated: true }, { status: 200, headers: noStoreHeaders });
  }

  // Auto-elevate if the user is logged into an authenticated Supabase account with role === 'admin'
  const authUser = await getAuthenticatedSupabaseUser();
  if (authUser && authUser.isAdmin) {
    const ip = getRequestIp(req);
    const signedToken = signAdminSession({
      adminId: authUser.id,
      email: authUser.email,
      mfaVerified: true,
      ip,
    });
    const response = NextResponse.json(
      { authenticated: true },
      { status: 200, headers: noStoreHeaders }
    );
    response.cookies.set(ADMIN_SESSION_COOKIE, signedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
    return response;
  }

  return NextResponse.json({ authenticated: false }, { status: 200, headers: noStoreHeaders });
}

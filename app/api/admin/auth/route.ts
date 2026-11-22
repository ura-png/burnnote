import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { getAuthenticatedSupabaseUser, isSupabaseUserAdmin } from '@/lib/supabase-server';
import { extractClientIpFromHeaders, isIpAllowedForAdmin } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  claimOnceDistributed,
  isAdminSessionRevokedDistributed,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
  shouldLogSecurityEvent,
} from '@/lib/rate-limit-server';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  safeTimingCompare,
  signAdminSession,
  verifyAdminSession,
  verifyTotpCodeWithStep,
} from '@/lib/crypto-server';

// Strict distributed anti-bruteforce guard for admin login (5 attempts / 15 min per IP)
async function checkAdminLoginLimit(ip: string): Promise<boolean> {
  return checkDistributedRateLimit('admin:auth', `ip:${ip}`, 5, 15 * 60);
}

const adminAuthSchema = z
  .object({
    email: z.string().trim().email().max(255).optional().or(z.literal('')),
    password: z.string().min(1).max(256).optional().or(z.literal('')),
    masterKey: z.string().min(1).max(256).optional().or(z.literal('')),
    totpCode: z.string().max(12).optional().or(z.literal('')),
  })
  .strict();

function getRequestIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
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

  // 0. Check IP Allowlist & Distributed IP Blocklist
  if (!isIpAllowedForAdmin(ip)) {
    return NextResponse.json(
      { success: false, error: 'Not Found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (await isIpBlockedDistributed(ip)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // 1. Strict distributed login rate limit (5 attempts / 15m)
  if (!(await checkAdminLoginLimit(ip))) {
    await recordThreatStrikeDistributed(ip, 'ADMIN_BREACH', true);
    if (shouldLogSecurityEvent(`admin_lockout:${ip}`, 60_000)) {
      await writeAdminAudit(
        'anonymous',
        'ADMIN_LOGIN_LOCKOUT',
        ip,
        `Admin login locked out & auto-banned IP ${ip} for 24h`
      );
    }
    return NextResponse.json(
      {
        success: false,
        error: 'Забагато спроб входу. Вашу IP-адресу автоматично заблоковано системою захисту (429).',
      },
      { status: 429, headers: { 'Retry-After': '900', 'Cache-Control': 'no-store' } }
    );
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413 });
  }

  let body: unknown;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > 4096) {
      return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413 });
    }
    body = JSON.parse(raw);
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

  // 2. Verify MFA TOTP if ADMIN_TOTP_SECRET is configured (with RFC 6238 §5.2 single-use anti-replay)
  let mfaVerified = false;
  if (totpSecret) {
    const totpCheck = totpCode ? verifyTotpCodeWithStep(totpSecret, totpCode) : { valid: false };
    const normalizedCode = (totpCode || '').replace(/\s+/g, '');
    const totpFresh =
      totpCheck.valid && typeof totpCheck.step === 'number'
        ? await claimOnceDistributed(`admin_totp:${totpCheck.step}:${normalizedCode}`, 120)
        : false;
    if (!totpCheck.valid || !totpFresh) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT', false);
      if (shouldLogSecurityEvent(`admin_mfa_fail:${ip}`, 15_000)) {
        await writeAdminAudit(
          email || 'unknown',
          'ADMIN_MFA_FAILED',
          ip,
          !totpCheck.valid
            ? `Invalid TOTP MFA code attempt from IP ${ip}`
            : `Replayed TOTP MFA code rejected from IP ${ip}`
        );
      }
      return NextResponse.json(
        { success: false, mfaRequired: true, error: 'Невірний або вже використаний 6-значний код MFA (TOTP).' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    mfaVerified = true;
  }

  let authenticatedAdminId: string | null = null;
  let authenticatedEmail: string | null = null;

  // 3A. Primary Path: Supabase Auth + strict `isSupabaseUserAdmin` verification
  // IMPORTANT: Uses an isolated ephemeral Supabase client (`persistSession: false`) instead of `supabaseAdmin`
  // so signing in a user can NEVER mutate the global service_role client's auth state.
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  if (email && password && supabaseUrl && supabaseAnonKey && isSupabaseConfigured()) {
    try {
      const ephemeralAuthClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const { data: authData, error: authError } = await ephemeralAuthClient.auth.signInWithPassword({
        email: email.toLowerCase(),
        password,
      });

      if (!authError && authData?.user && isSupabaseUserAdmin(authData.user)) {
        authenticatedAdminId = authData.user.id;
        authenticatedEmail = authData.user.email || email.toLowerCase();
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
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT', false);
    if (shouldLogSecurityEvent(`admin_fail:${ip}`, 15_000)) {
      await writeAdminAudit(
        email || 'anonymous',
        'UNAUTHORIZED_ADMIN_ATTEMPT',
        ip,
        `Failed admin authentication attempt from IP ${ip}`
      );
    }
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

  response.cookies.delete('burnnote_admin_token');

  return response;
}

/**
 * Lightweight session check for admin-only UI toggle (verifies HttpOnly signed cookie
 * or active Supabase Auth session with verified admin role when TOTP MFA is not required).
 */
export async function GET(req: NextRequest) {
  const noStoreHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };
  const ip = getRequestIp(req);
  if (!isIpAllowedForAdmin(ip) || (await isIpBlockedDistributed(ip))) {
    return NextResponse.json({ authenticated: false }, { status: 200, headers: noStoreHeaders });
  }
  const getAllowed = await checkDistributedRateLimit('admin:auth:check', ip, 30, 60);
  if (!getAllowed) {
    return NextResponse.json({ authenticated: false }, { status: 429, headers: noStoreHeaders });
  }
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifyAdminSession(token);
  if (session && session.role === 'admin') {
    const revoked = await isAdminSessionRevokedDistributed(session.jti, session.iat);
    if (!revoked) {
      return NextResponse.json({ authenticated: true }, { status: 200, headers: noStoreHeaders });
    }
  }

  // If ADMIN_TOTP_SECRET is configured, require explicit TOTP login via /security/gate (no silent auto-elevation)
  const totpRequired = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  if (totpRequired) {
    return NextResponse.json({ authenticated: false }, { status: 200, headers: noStoreHeaders });
  }

  // Fast-path: if there is no Supabase auth cookie in request, return false immediately without hitting Supabase
  const hasSbCookie = req.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') || c.name.includes('auth-token'));
  if (!hasSbCookie) {
    return NextResponse.json({ authenticated: false }, { status: 200, headers: noStoreHeaders });
  }

  // Auto-elevate if the user is logged into an authenticated Supabase account with role === 'admin'
  const authUser = await getAuthenticatedSupabaseUser();
  if (authUser && authUser.isAdmin) {
    const signedToken = signAdminSession({
      adminId: authUser.id,
      email: authUser.email,
      mfaVerified: false,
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

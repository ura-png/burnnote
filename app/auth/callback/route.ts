import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { isSupabaseUserAdmin } from '@/lib/supabase-server';
import { sanitizeNextRedirectPath } from '@/lib/auth-server';
import { getCanonicalAppOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders, isIpAllowedForAdmin } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  signAdminSession,
} from '@/lib/crypto-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Supabase Auth OAuth & Email Confirmation Callback (`/auth/callback`)
 * Exchanges PKCE `code` for an authenticated Supabase session cookie.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = (url.searchParams.get('code') || '').trim();
  const nextPath = sanitizeNextRedirectPath(url.searchParams.get('next'));
  const appBase = getCanonicalAppOrigin(req);
  const ip = extractClientIpFromHeaders(req.headers);

  if (await isIpBlockedDistributed(ip)) {
    return NextResponse.redirect(new URL('/auth/login?error=access_restricted', appBase));
  }

  const allowed = await checkDistributedRateLimit('auth:callback', ip, 15, 60);
  if (!allowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return NextResponse.redirect(new URL('/auth/login?error=rate_limited', appBase));
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  // Validate PKCE authorization code format before making upstream Supabase Auth request
  if (
    !code ||
    code.length < 10 ||
    code.length > 256 ||
    !/^[a-zA-Z0-9._-]+$/.test(code) ||
    !supabaseUrl ||
    !supabaseAnonKey
  ) {
    return NextResponse.redirect(new URL('/auth/login?error=invalid_callback', appBase));
  }

  const redirectTarget = new URL(nextPath, appBase);
  const response = NextResponse.redirect(redirectTarget);
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data?.user) {
    return NextResponse.redirect(new URL('/auth/login?error=auth_callback_failed', appBase));
  }

  // Ensure profile row exists in `public.profiles` (defense-in-depth alongside DB trigger)
  if (isSupabaseConfigured()) {
    try {
      await supabaseAdmin.from('profiles').upsert(
        {
          id: data.user.id,
          email: data.user.email || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true }
      );
    } catch {}
  }

  // Automatically issue signed Admin Session cookie if the authenticated user has admin privileges
  // and ADMIN_TOTP_SECRET is not enforcing mandatory 2FA on /security/gate
  const totpRequired = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  if (!totpRequired && isSupabaseUserAdmin(data.user) && isIpAllowedForAdmin(ip)) {
    const adminToken = signAdminSession({
      adminId: data.user.id,
      email: data.user.email || 'admin@burnnote.security',
      mfaVerified: false,
      ip,
    });
    response.cookies.set(ADMIN_SESSION_COOKIE, adminToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
  }

  return response;
}

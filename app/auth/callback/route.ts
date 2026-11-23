import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { sanitizeNextRedirectPath } from '@/lib/auth-server';
import { getCanonicalAppOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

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

  const makeNoStoreRedirect = (path: string) => {
    const res = NextResponse.redirect(new URL(path, appBase));
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.headers.set('Pragma', 'no-cache');
    return res;
  };

  if (await isIpBlockedDistributed(ip)) {
    return makeNoStoreRedirect('/auth/login?error=access_restricted');
  }

  const allowed = await checkDistributedRateLimit('auth:callback', ip, 15, 60);
  if (!allowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return makeNoStoreRedirect('/auth/login?error=rate_limited');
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
    return makeNoStoreRedirect('/auth/login?error=invalid_callback');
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
          response.cookies.set(name, value, {
            ...options,
            secure: process.env.NODE_ENV === 'production' ? true : options.secure,
            sameSite: options.sameSite || 'lax',
          });
        });
      },
    },
  });

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data?.user) {
    const failAllowed = await checkDistributedRateLimit('auth:callback:fail', ip, 5, 300);
    if (!failAllowed) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    }
    return makeNoStoreRedirect('/auth/login?error=auth_callback_failed');
  }

  // Ensure profile row exists in `public.profiles` & record zero-PII OAuth login audit event
  if (isSupabaseConfigured()) {
    const provider =
      typeof data.user.app_metadata?.provider === 'string'
        ? data.user.app_metadata.provider
        : 'oauth';
    await Promise.allSettled([
      supabaseAdmin.from('profiles').upsert(
        {
          id: data.user.id,
          email: data.user.email || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id', ignoreDuplicates: true }
      ),
      supabaseAdmin.from('security_logs').insert({
        ip_address: ip,
        action: 'USER_LOGIN',
        details: `Успішний вхід користувача через ${provider} callback (PKCE).`,
      }),
    ]);
  }

  // Security Boundary: OAuth / email-link callbacks NEVER silently issue an Admin Console session cookie.
  // Even if an attacker compromises a Google account or intercepts a recovery link, `/security` remains locked
  // behind `/security/gate` + ADMIN_SECRET_KEY (+ optional TOTP MFA).
  return response;
}

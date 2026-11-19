import { NextRequest, NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { isSupabaseUserAdmin } from '@/lib/supabase-server';
import { sanitizeNextRedirectPath } from '@/lib/auth-server';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  signAdminSession,
} from '@/lib/crypto-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getAppBaseUrl(req: NextRequest): string {
  const origin = req.nextUrl.origin.replace(/\/+$/, '');
  const hostname = req.nextUrl.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return origin;
  }
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && (configured.startsWith('https://') || configured.startsWith('http://'))) {
    return configured;
  }
  return origin;
}

/**
 * Supabase Auth OAuth & Email Confirmation Callback (`/auth/callback`)
 * Exchanges PKCE `code` for an authenticated Supabase session cookie.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get('code');
  const nextPath = sanitizeNextRedirectPath(url.searchParams.get('next'));
  const appBase = getAppBaseUrl(req);

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  if (!code || !supabaseUrl || !supabaseAnonKey) {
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
    } catch {
      // Non-blocking if migration hasn't been applied yet
    }
  }

  // Automatically issue signed Admin Session cookie if the authenticated user has admin privileges
  if (isSupabaseUserAdmin(data.user)) {
    const ip =
      req.headers.get('cf-connecting-ip')?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      '127.0.0.1';
    const adminToken = signAdminSession({
      adminId: data.user.id,
      email: data.user.email || 'admin@burnnote.security',
      mfaVerified: true,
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

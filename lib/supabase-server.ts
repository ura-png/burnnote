import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

export interface AuthenticatedSupabaseUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
  authProvider: string;
  isAdmin: boolean;
  createdAt: string | null;
}

export function isSupabaseUserAdmin(user: {
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  new_email?: string | null;
  app_metadata?: Record<string, any> | null;
}): boolean {
  if (!user) return false;
  const provider =
    typeof user.app_metadata?.provider === 'string'
      ? user.app_metadata.provider
      : 'email';
  const isConfirmed =
    Boolean(user.email_confirmed_at) ||
    Boolean(user.confirmed_at) ||
    provider === 'google' ||
    provider === 'apple';
  // Never grant admin to an unconfirmed email or while an unconfirmed email change is pending
  if (!isConfirmed || Boolean(user.new_email)) return false;
  if (user.app_metadata?.role === 'admin') return true;
  const email = (user.email || '').trim().toLowerCase();
  if (!email) return false;
  const allowedEmails = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return allowedEmails.includes(email);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSupabasePublicEnv(): { url: string; anonKey: string; configured: boolean } {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const configured =
    Boolean(url) &&
    Boolean(anonKey) &&
    !url.includes('placeholder') &&
    !anonKey.includes('placeholder') &&
    isValidHttpUrl(url);

  return {
    url: configured ? url : 'https://placeholder-url.supabase.co',
    anonKey: configured ? anonKey : 'placeholder-anon-key',
    configured,
  };
}

export function isSupabaseAuthConfigured(): boolean {
  return getSupabasePublicEnv().configured;
}

/**
 * Create a cookie-bound Supabase SSR client for Next.js Route Handlers and Server Actions.
 */
export function createSupabaseServerClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  const cookieStore = cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is not permitted; safe to ignore.
        }
      },
    },
  });
}

/**
 * Authoritatively verifies the active Supabase Auth user against the Supabase Auth server
 * via `supabase.auth.getUser()` (never trusts unverified client claims).
 */
export async function getAuthenticatedSupabaseUser(): Promise<AuthenticatedSupabaseUser | null> {
  if (!isSupabaseAuthConfigured()) return null;

  try {
    // Fast-path: if the request has no Supabase Auth cookies (`sb-*`), skip client creation & network round-trip
    const cookieStore = cookies();
    const hasSbAuthCookie = cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') || c.name.includes('auth-token'));
    if (!hasSbAuthCookie) {
      return null;
    }

    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user || !data.user.email) {
      return null;
    }

    const user = data.user;
    const provider =
      typeof user.app_metadata?.provider === 'string'
        ? user.app_metadata.provider
        : 'email';

    // OAuth providers (Google / Apple) verify email ownership; email/password requires email_confirmed_at
    const emailConfirmed =
      Boolean(user.email_confirmed_at) ||
      Boolean((user as any).confirmed_at) ||
      provider === 'google' ||
      provider === 'apple';

    return {
      id: user.id,
      email: user.email || '',
      emailConfirmed,
      authProvider: provider,
      isAdmin: emailConfirmed && isSupabaseUserAdmin(user),
      createdAt: user.created_at || null,
    };
  } catch {
    return null;
  }
}

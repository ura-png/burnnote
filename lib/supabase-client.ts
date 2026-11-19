import { createBrowserClient } from '@supabase/ssr';

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

export function isSupabaseClientConfigured(): boolean {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  if (supabaseUrl.includes('placeholder') || supabaseAnonKey.includes('placeholder')) return false;
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const safeUrl = isSupabaseClientConfigured() ? supabaseUrl : 'https://placeholder-url.supabase.co';
const safeKey = isSupabaseClientConfigured() ? supabaseAnonKey : 'placeholder-anon-key';

/**
 * Cookie-backed Supabase browser client (@supabase/ssr) so PKCE code_verifier
 * works seamlessly with server-side `/auth/callback` OAuth & email confirmation flows.
 */
export const supabaseBrowser = createBrowserClient(safeUrl, safeKey, {
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

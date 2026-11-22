import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
// Strictly require SUPABASE_SERVICE_ROLE_KEY for admin client (never fall back to public anon key)
const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export function isSupabaseConfigured(): boolean {
  if (!supabaseUrl || !supabaseServiceRoleKey) return false;
  if (supabaseUrl.includes("placeholder") || supabaseServiceRoleKey.includes("placeholder")) return false;
  if (supabaseAnonKey && supabaseServiceRoleKey === supabaseAnonKey) return false;
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// Fallback dummy client for build time / pre-configuration
const safeUrl = isSupabaseConfigured() ? supabaseUrl : "https://placeholder-url.supabase.co";
const safeKey = isSupabaseConfigured() ? supabaseServiceRoleKey : "placeholder-key";

export const supabaseAdmin = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
  global: {
    fetch: (url, options) => {
      return fetch(url, {
        ...options,
        signal: options?.signal || AbortSignal.timeout(8000),
      });
    },
  },
});

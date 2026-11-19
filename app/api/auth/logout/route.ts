import { NextResponse } from 'next/server';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { ADMIN_SESSION_COOKIE, USER_SESSION_COOKIE } from '@/lib/crypto-server';

export const runtime = 'nodejs';

export async function POST() {
  if (isSupabaseAuthConfigured()) {
    try {
      const supabase = createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {}
  }

  const response = NextResponse.json(
    { success: true },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
  response.cookies.delete(USER_SESSION_COOKIE);
  response.cookies.delete(ADMIN_SESSION_COOKIE);
  return response;
}

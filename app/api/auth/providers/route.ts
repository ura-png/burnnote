import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Checks which OAuth providers are currently enabled in Supabase Auth (`/auth/v1/settings`)
 * so the client UI can show a clean error instead of redirecting into a raw 400 JSON page.
 */
export async function GET() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const appleEnvFlag =
    (process.env.NEXT_PUBLIC_ENABLE_APPLE_AUTH || 'false').trim().toLowerCase() === 'true';

  if (!url || !anonKey || url.includes('placeholder')) {
    return NextResponse.json(
      { google: false, apple: false, email: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { google: true, apple: appleEnvFlag, email: true },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const data = await res.json();
    return NextResponse.json(
      {
        email: Boolean(data?.external?.email),
        google: Boolean(data?.external?.google),
        apple: appleEnvFlag && Boolean(data?.external?.apple),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { google: true, apple: appleEnvFlag, email: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

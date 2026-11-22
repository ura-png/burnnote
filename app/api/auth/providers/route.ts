import { NextRequest, NextResponse } from 'next/server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { checkDistributedRateLimit, isIpBlockedDistributed } from '@/lib/rate-limit-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

let cachedProviderResult: {
  data: { email: boolean; google: boolean; apple: boolean };
  expiresAt: number;
} | null = null;

/**
 * Checks which OAuth providers are currently enabled in Supabase Auth (`/auth/v1/settings`)
 * with a 5-minute in-memory cache so repeated modal opens do not amplify upstream network calls.
 */
export async function GET(req: NextRequest) {
  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { google: false, apple: false, email: false },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const allowed = await checkDistributedRateLimit('auth:providers', clientIp, 30, 60);
  if (!allowed) {
    return NextResponse.json(
      { google: false, apple: false, email: false },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const now = Date.now();
  if (cachedProviderResult && cachedProviderResult.expiresAt > now) {
    return NextResponse.json(cachedProviderResult.data, {
      status: 200,
      headers: { 'Cache-Control': 'private, max-age=60' },
    });
  }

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
    const resolved = {
      email: Boolean(data?.external?.email),
      google: Boolean(data?.external?.google),
      apple: appleEnvFlag && Boolean(data?.external?.apple),
    };
    cachedProviderResult = {
      data: resolved,
      expiresAt: now + 5 * 60 * 1000,
    };
    return NextResponse.json(resolved, {
      status: 200,
      headers: { 'Cache-Control': 'private, max-age=60' },
    });
  } catch {
    return NextResponse.json(
      { google: true, apple: appleEnvFlag, email: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

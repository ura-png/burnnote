import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { ADMIN_SESSION_COOKIE, USER_SESSION_COOKIE, verifyAdminSession } from '@/lib/crypto-server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  revokeAdminSessionDistributed,
} from '@/lib/rate-limit-server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const noStoreHeaders = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json({ success: false }, { status: 403, headers: noStoreHeaders });
  }

  const allowed = await checkDistributedRateLimit('auth:logout', clientIp, 30, 60);
  if (!allowed) {
    return NextResponse.json({ success: false }, { status: 429, headers: noStoreHeaders });
  }

  const rawAdminToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  const adminSession = verifyAdminSession(rawAdminToken);
  if (adminSession?.jti) {
    await revokeAdminSessionDistributed(adminSession.jti);
  }

  // Only invoke Supabase Auth signOut if the request actually carries an sb-* auth cookie
  const hasSbCookie = req.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') || c.name.includes('auth-token'));

  if (hasSbCookie && isSupabaseAuthConfigured()) {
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
        ...noStoreHeaders,
        'Clear-Site-Data': '"cache"',
      },
    }
  );
  response.cookies.delete(USER_SESSION_COOKIE);
  response.cookies.delete(ADMIN_SESSION_COOKIE);
  response.cookies.delete('burnnote_admin_token');
  return response;
}

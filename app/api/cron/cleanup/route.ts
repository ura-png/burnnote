import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ADMIN_SESSION_COOKIE,
  safeTimingCompare,
  verifyAdminSession,
} from '@/lib/crypto-server';
import { cleanupExpiredNotesAndFiles } from '@/lib/storage-server';
import { applyAuthTimingFloor } from '@/lib/auth-server';
import { extractClientIpFromHeaders, getRateLimitIpKey, isIpAllowedForAdmin } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isAdminSessionRevokedDistributed,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

async function isAuthorizedCronOrAdmin(req: NextRequest, clientIp: string): Promise<boolean> {
  // 1. Check Authorization: Bearer <CRON_SECRET | ADMIN_SECRET_KEY> (used by Vercel Cron / schedulers)
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const adminSecret = (process.env.ADMIN_SECRET_KEY || '').trim();

  if (bearer && bearer.length <= 256) {
    // Vercel Cron uses dynamic infrastructure IPs -> authorize CRON_SECRET directly
    if (cronSecret && safeTimingCompare(bearer, cronSecret)) return true;
    // Manual admin bearer calls using ADMIN_SECRET_KEY must still obey ADMIN_ALLOWED_IPS
    if (adminSecret && isIpAllowedForAdmin(clientIp) && safeTimingCompare(bearer, adminSecret)) return true;
  }

  // 2. Check signed 2h HttpOnly Admin Session cookie (must pass IP allowlist & revocation check)
  if (!isIpAllowedForAdmin(clientIp)) {
    return false;
  }
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const session = verifyAdminSession(token, req.headers.get('user-agent'));
    const currentBoundIp = getRateLimitIpKey(clientIp);
    if (session && session.role === 'admin' && session.ip === currentBoundIp) {
      const revoked = await isAdminSessionRevokedDistributed(session.jti, session.iat);
      if (!revoked) return true;
    }
  } catch {}

  return false;
}

async function handleCleanup(req: NextRequest) {
  const startMs = Date.now();
  const noStoreHeaders = { 'Cache-Control': 'no-store' };
  const clientIp = extractClientIpFromHeaders(req.headers);

  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403, headers: noStoreHeaders });
  }

  const allowed = await checkDistributedRateLimit('cron:cleanup', clientIp, 10, 60);
  if (!allowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429, headers: noStoreHeaders });
  }

  if (!(await isAuthorizedCronOrAdmin(req, clientIp))) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    await applyAuthTimingFloor(startMs, 250, 120);
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401, headers: noStoreHeaders });
  }

  const result = await cleanupExpiredNotesAndFiles();
  return NextResponse.json(
    {
      success: true,
      ...result,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: noStoreHeaders }
  );
}

export async function GET(req: NextRequest) {
  return handleCleanup(req);
}

export async function POST(req: NextRequest) {
  return handleCleanup(req);
}

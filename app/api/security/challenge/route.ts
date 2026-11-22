import { NextRequest, NextResponse } from 'next/server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { createPowChallenge } from '@/lib/pow-server';
import {
  checkDistributedRateLimit,
  getDefenseShieldStateDistributed,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Issues a short-lived (5 min) HMAC-signed SHA-256 Proof-of-Work challenge bound to the client's IP.
 * Scales difficulty dynamically from 14 bits (normal) to 18 bits when Under-Attack Shield is active.
 */
export async function GET(req: NextRequest) {
  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'IP blocked by security policy (403).' },
      { status: 403, headers }
    );
  }

  const allowed = await checkDistributedRateLimit('pow:challenge', clientIp, 30, 60);
  if (!allowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json(
      { success: false, error: 'Too many security challenge requests (429).' },
      { status: 429, headers: { ...headers, 'Retry-After': '60' } }
    );
  }

  const shieldState = await getDefenseShieldStateDistributed();
  const challenge = createPowChallenge(clientIp, shieldState.isUnderAttackActive);

  return NextResponse.json(
    {
      success: true,
      token: challenge.token,
      difficulty: challenge.difficulty,
      expiresAt: challenge.expiresAt,
      underAttack: shieldState.isUnderAttackActive,
    },
    { status: 200, headers }
  );
}

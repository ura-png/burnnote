import crypto from 'crypto';
import { getRateLimitIpKey } from '@/lib/client-ip';
import { safeTimingCompare } from '@/lib/crypto-server';

/**
 * Stateless HMAC-Signed Proof-of-Work (SHA-256 Hashcash) Anti-Spam Shield
 *
 * - Normal anonymous mode: 14 leading zero bits (~16,384 hashes -> ~20-40ms in a real browser)
 * - Under-Attack Shield mode: 18 leading zero bits (~262,144 hashes -> ~0.35s in a browser; crushes botnets 16x)
 * - Bound to requester's normalized IP/subnet hash + 5-minute TTL + single-use nonce claim (prevents replay)
 */

const POW_TTL_MS = 5 * 60 * 1000;
const EPHEMERAL_POW_SECRET = crypto.randomBytes(32).toString('hex');

function getPowSecret(): string {
  const dedicated = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (dedicated) return `pow_v1:${dedicated}`;
  const adminKey = (process.env.ADMIN_SECRET_KEY || '').trim();
  if (adminKey) return `pow_v1:${adminKey}`;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (serviceKey && !serviceKey.includes('placeholder')) {
    return crypto.createHash('sha256').update(`pow_v1_srv:${serviceKey}`).digest('hex');
  }
  return EPHEMERAL_POW_SECRET;
}

function hashIpForPow(ip: string): string {
  const key = getRateLimitIpKey(ip);
  return crypto.createHash('sha256').update(`pow_ip:${key}:${getPowSecret()}`).digest('hex').slice(0, 16);
}

export interface PowChallengePayload {
  nonce: string;
  difficulty: number;
  ipHash: string;
  exp: number;
}

export function createPowChallenge(ip: string, underAttack: boolean): {
  token: string;
  difficulty: number;
  expiresAt: number;
} {
  const difficulty = underAttack ? 18 : 14;
  const exp = Date.now() + POW_TTL_MS;
  const payload: PowChallengePayload = {
    nonce: crypto.randomBytes(16).toString('hex'),
    difficulty,
    ipHash: hashIpForPow(ip),
    exp,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getPowSecret()).update(b64).digest('hex');
  return {
    token: `${b64}.${sig}`,
    difficulty,
    expiresAt: exp,
  };
}

function countLeadingZeroBits(buf: Buffer): number {
  let bits = 0;
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i];
    if (byte === 0) {
      bits += 8;
    } else {
      for (let mask = 0x80; mask > 0; mask >>= 1) {
        if ((byte & mask) === 0) bits += 1;
        else return bits;
      }
    }
  }
  return bits;
}

export function verifyPowSolution(params: {
  challengeToken: string | null | undefined;
  solution: string | null | undefined;
  ip: string;
  minDifficulty?: number;
}): { valid: boolean; nonce?: string; reason?: string } {
  const { challengeToken, solution, ip, minDifficulty = 14 } = params;
  if (!challengeToken || !solution) {
    return { valid: false, reason: 'missing_pow' };
  }
  if (challengeToken.length > 512 || solution.length > 64 || !/^[0-9a-zA-Z_-]+$/.test(solution)) {
    return { valid: false, reason: 'invalid_format' };
  }

  try {
    const parts = challengeToken.split('.');
    if (parts.length !== 2) return { valid: false, reason: 'invalid_token' };
    const [b64, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getPowSecret()).update(b64).digest('hex');
    if (!safeTimingCompare(expectedSig, sig)) {
      return { valid: false, reason: 'invalid_signature' };
    }

    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as PowChallengePayload;
    if (!payload.nonce || !payload.exp || Date.now() > payload.exp) {
      return { valid: false, reason: 'expired' };
    }

    if (typeof payload.difficulty !== 'number' || payload.difficulty < minDifficulty || payload.difficulty > 24) {
      return { valid: false, reason: 'insufficient_difficulty' };
    }

    const expectedIpHash = hashIpForPow(ip);
    if (!safeTimingCompare(payload.ipHash, expectedIpHash)) {
      return { valid: false, reason: 'ip_mismatch' };
    }

    const digest = crypto
      .createHash('sha256')
      .update(`${challengeToken}:${solution}`)
      .digest();

    if (countLeadingZeroBits(digest) < payload.difficulty) {
      return { valid: false, reason: 'invalid_work' };
    }

    return { valid: true, nonce: payload.nonce };
  } catch {
    return { valid: false, reason: 'parse_error' };
  }
}

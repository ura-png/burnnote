/**
 * Browser-Side SHA-256 Hashcash Proof-of-Work Solver (Web Crypto API)
 * Invisible to real humans (~20-40ms for 14-bit difficulty) while defeating automated spam scripts.
 */

function hasLeadingZeroBits(bytes: Uint8Array, requiredBits: number): boolean {
  let remaining = requiredBits;
  for (let i = 0; i < bytes.length && remaining > 0; i++) {
    const byte = bytes[i];
    if (remaining >= 8) {
      if (byte !== 0) return false;
      remaining -= 8;
    } else {
      const mask = 0xff << (8 - remaining);
      return (byte & mask) === 0;
    }
  }
  return true;
}

export async function solvePowChallengeClient(
  challengeToken: string,
  difficulty: number
): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable for security verification.');
  }

  const clampedDiff = Math.min(22, Math.max(8, Math.floor(difficulty)));
  const encoder = new TextEncoder();
  const maxAttempts = clampedDiff >= 18 ? 4_000_000 : 500_000;

  for (let counter = 0; counter < maxAttempts; counter++) {
    const candidate = counter.toString(36);
    const data = encoder.encode(`${challengeToken}:${candidate}`);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    if (hasLeadingZeroBits(new Uint8Array(digest), clampedDiff)) {
      return candidate;
    }
    // Yield periodically to keep browser UI completely responsive during higher difficulty
    if (counter > 0 && counter % 2500 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  throw new Error('Security challenge timed out. Please try again.');
}

export async function fetchAndSolvePowChallenge(): Promise<{
  powChallenge: string;
  powSolution: string;
} | null> {
  try {
    const res = await fetch('/api/security/challenge', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.success || !data?.token || typeof data?.difficulty !== 'number') {
      return null;
    }
    const solution = await solvePowChallengeClient(data.token, data.difficulty);
    return {
      powChallenge: data.token,
      powSolution: solution,
    };
  } catch {
    return null;
  }
}

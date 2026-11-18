import crypto from 'crypto';

/**
 * Constant-time string comparison to prevent side-channel timing attacks (CWE-208)
 */
export function safeTimingCompare(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * PBKDF2 Password Hashing with dynamic 16-byte cryptographic salt (CWE-759)
 */
export function hashPasswordPbkdf2(password: string, customSalt?: string): string {
  const salt = customSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Constant-time PBKDF2 verification supporting dynamic salted & legacy hashes
 */
export function verifyPasswordPbkdf2(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  if (storedHash.includes(':')) {
    const [salt, expectedHash] = storedHash.split(':');
    const computed = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
    return safeTimingCompare(computed, expectedHash);
  }
  const legacyComputed = crypto.pbkdf2Sync(password, 'burnnote_salt_2026', 10000, 64, 'sha512').toString('hex');
  return safeTimingCompare(legacyComputed, storedHash);
}

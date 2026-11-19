import crypto from 'crypto';

export const ADMIN_SESSION_COOKIE = 'burnnote_admin_session';
export const USER_SESSION_COOKIE = 'burnnote_user_session';
export const TERMS_COOKIE_NAME = 'burnnote_terms_accepted';
export const ADMIN_SESSION_TTL_SECONDS = 2 * 60 * 60; // 2 hours (Spec 5.1)
export const STORAGE_BUCKET = 'burnnote-files';

const STORAGE_FILE_PATH_REGEX = /^notes\/[A-Za-z0-9_-]{8,64}\/[A-Za-z0-9_-]{8,64}\.bin$/;

export function isValidStorageFilePath(filePath: string | null | undefined): filePath is string {
  if (!filePath || typeof filePath !== 'string') return false;
  if (filePath.includes('..') || filePath.includes('\\')) return false;
  return STORAGE_FILE_PATH_REGEX.test(filePath);
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = (process.env.ADMIN_SECRET_KEY || '').trim();
  return configured || EPHEMERAL_FALLBACK_SECRET;
}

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

export interface AdminSessionPayload {
  adminId: string;
  email: string;
  role: 'admin';
  mfaVerified: boolean;
  ip: string;
  iat: number;
  exp: number;
}

/**
 * Sign a short-lived (2h) HttpOnly Admin Session Token with HMAC-SHA256
 */
export function signAdminSession(input: {
  adminId: string;
  email: string;
  mfaVerified: boolean;
  ip: string;
}): string {
  const now = Date.now();
  const payload: AdminSessionPayload = {
    ...input,
    role: 'admin',
    iat: now,
    exp: now + ADMIN_SESSION_TTL_SECONDS * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `admin:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify a signed Admin Session Token (constant-time HMAC + role + expiry check)
 */
export function verifyAdminSession(token: string | null | undefined): AdminSessionPayload | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `admin:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return null;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as AdminSessionPayload;
    if (parsed.role !== 'admin') return null;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Sign a Terms-of-Service acceptance token (HttpOnly cookie for Terms Gate)
 */
export function signTermsToken(): string {
  const payload = {
    v: 'v1',
    acceptedAt: Date.now(),
    exp: Date.now() + 365 * 24 * 60 * 60 * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `terms:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify a signed Terms Gate token
 */
export function verifyTermsToken(token: string | null | undefined): boolean {
  if (!token) return false;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return false;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `terms:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return false;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    return parsed?.v === 'v1' && typeof parsed.exp === 'number' && Date.now() <= parsed.exp;
  } catch {
    return false;
  }
}

/**
 * Decode RFC 4648 Base32 string to Buffer (used for TOTP MFA secrets)
 */
function base32ToBuffer(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

/**
 * Verify a 6-digit RFC 6238 TOTP code (SHA-1, 30s period, +/- 1 window drift tolerance)
 */
export function verifyTotpCode(secretBase32: string, code: string): boolean {
  if (!secretBase32 || !code) return false;
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;

  try {
    const key = base32ToBuffer(secretBase32);
    if (key.length === 0) return false;
    const currentStep = Math.floor(Date.now() / 1000 / 30);

    for (const delta of [-1, 0, 1]) {
      const counter = BigInt(currentStep + delta);
      const buf = Buffer.alloc(8);
      buf.writeBigUInt64BE(counter);

      const hmac = crypto.createHmac('sha1', key).update(buf).digest();
      const offset = hmac[hmac.length - 1] & 0x0f;
      const binary =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
      const otp = (binary % 1_000_000).toString().padStart(6, '0');
      if (safeTimingCompare(otp, normalized)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export interface FileUploadProofPayload {
  noteId: string;
  filePath: string;
  fileSizeBytes: number;
  userId?: string | null;
  exp: number;
}

/**
 * Sign a short-lived (10 min) upload proof binding a pre-allocated noteId + storage path + userId
 */
export function signFileUploadProof(input: {
  noteId: string;
  filePath: string;
  fileSizeBytes: number;
  userId?: string | null;
}): string {
  const payload: FileUploadProofPayload = {
    ...input,
    exp: Date.now() + 10 * 60 * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `upload:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify upload proof token (constant-time HMAC + path format + expiry)
 */
export function verifyFileUploadProof(token: string | null | undefined): FileUploadProofPayload | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `upload:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return null;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as FileUploadProofPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (!isValidStorageFilePath(parsed.filePath)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface FileAccessTokenPayload {
  noteId: string;
  filePath: string;
  isFinalView: boolean;
  exp: number;
}

/**
 * Sign a short-lived (3 min) file access token issued ONLY after successful consume_note
 */
export function signFileAccessToken(input: {
  noteId: string;
  filePath: string;
  isFinalView: boolean;
}): string {
  const payload: FileAccessTokenPayload = {
    ...input,
    exp: Date.now() + 3 * 60 * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `file_access:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify a file access token (used for Signed Download URL & Burn endpoints)
 */
export function verifyFileAccessToken(token: string | null | undefined): FileAccessTokenPayload | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `file_access:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return null;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as FileAccessTokenPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (!isValidStorageFilePath(parsed.filePath)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface VerifiedUserSessionCookie {
  id: string;
  email: string;
  plan?: string;
  subscriptionStatus?: string;
  planExpiresAt?: string | null;
  billingCycle?: string;
  credits?: number;
  iat?: number;
  exp?: number;
}

/**
 * Verify a signed `burnnote_user_session` HttpOnly cookie token (HMAC-SHA256).
 */
export function verifyUserSessionToken(token: string | null | undefined): VerifiedUserSessionCookie | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [base64, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(base64).digest('hex');
    if (!safeTimingCompare(expectedSig, sig)) return null;
    const jsonStr = Buffer.from(base64, 'base64').toString('utf8');
    const data = JSON.parse(jsonStr) as VerifiedUserSessionCookie;
    if (data.exp && Date.now() > data.exp) {
      return null;
    }
    if (!data.id) return null;
    return data;
  } catch {
    return null;
  }
}

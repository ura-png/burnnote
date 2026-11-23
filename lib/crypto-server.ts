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
  // Prefer dedicated ADMIN_SESSION_SECRET if configured for cryptographic separation from login key
  const dedicated = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (dedicated) return dedicated;
  const configured = (process.env.ADMIN_SECRET_KEY || '').trim();
  if (configured) return configured;
  // Deterministic cross-instance fallback derived from server-only service key so Vercel Serverless
  // instances never mismatch HMAC tokens if ADMIN_SECRET_KEY is temporarily unset.
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (serviceKey && !serviceKey.includes('placeholder')) {
    return crypto.createHash('sha256').update(`burnnote_hmac_fallback_v1:${serviceKey}`).digest('hex');
  }
  return EPHEMERAL_FALLBACK_SECRET;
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

export interface AdminSessionPayload {
  jti: string;
  adminId: string;
  email: string;
  role: 'admin';
  mfaVerified: boolean;
  ip: string;
  uaHash: string;
  iat: number;
  exp: number;
}

/**
 * Deterministic HMAC fingerprint of client User-Agent for admin session binding.
 * Defeats cookie hijacking across different devices sharing the same Wi-Fi/NAT/VPN IP.
 */
export function hashUserAgentForBinding(userAgent: string | null | undefined): string {
  const normalized = (userAgent || 'unknown').trim().slice(0, 256);
  return crypto
    .createHmac('sha256', `ua_bind:${getSigningSecret()}`)
    .update(normalized)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Sign a short-lived (2h) HttpOnly Admin Session Token with HMAC-SHA256 + unique `jti` + IP + User-Agent binding
 */
export function signAdminSession(input: {
  adminId: string;
  email: string;
  mfaVerified: boolean;
  ip: string;
  userAgent?: string | null;
}): string {
  const now = Date.now();
  const payload: AdminSessionPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    adminId: input.adminId,
    email: input.email,
    mfaVerified: input.mfaVerified,
    ip: input.ip,
    uaHash: hashUserAgentForBinding(input.userAgent),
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
 * Verify a signed Admin Session Token (constant-time HMAC + role + expiry + User-Agent fingerprint check)
 */
export function verifyAdminSession(
  token: string | null | undefined,
  currentUserAgent?: string | null
): AdminSessionPayload | null {
  if (!token || token.length > 1024) return null;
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
    const now = Date.now();
    if (!parsed.exp || now > parsed.exp) return null;
    if (!parsed.iat || parsed.iat > now + 60_000) return null;
    // Enforce browser User-Agent fingerprint binding whenever caller provides current UA
    if (currentUserAgent !== undefined) {
      if (!parsed.uaHash || !safeTimingCompare(parsed.uaHash, hashUserAgentForBinding(currentUserAgent))) {
        return null;
      }
    }
    // If ADMIN_TOTP_SECRET is configured on server, strictly require mfaVerified === true in token
    const totpRequired = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
    if (totpRequired && !parsed.mfaVerified) return null;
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
  if (!token || token.length > 512) return false;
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
 * Returns the matched time-step so callers can enforce RFC 6238 §5.2 single-use replay protection.
 */
export function verifyTotpCodeWithStep(
  secretBase32: string,
  code: string
): { valid: boolean; step?: number } {
  if (!secretBase32 || !code) return { valid: false };
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return { valid: false };

  try {
    const key = base32ToBuffer(secretBase32);
    if (key.length === 0) return { valid: false };
    const currentStep = Math.floor(Date.now() / 1000 / 30);

    for (const delta of [-1, 0, 1]) {
      const matchedStep = currentStep + delta;
      const counter = BigInt(matchedStep);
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
        return { valid: true, step: matchedStep };
      }
    }
  } catch {
    return { valid: false };
  }
  return { valid: false };
}

export function verifyTotpCode(secretBase32: string, code: string): boolean {
  return verifyTotpCodeWithStep(secretBase32, code).valid;
}

export interface FileUploadProofPayload {
  noteId: string;
  filePath: string;
  fileSizeBytes: number;
  userId?: string | null;
  ipHash?: string;
  exp: number;
}

/**
 * Sign a short-lived (10 min) upload proof binding a pre-allocated noteId + storage path + userId + requester IP
 */
export function signFileUploadProof(input: {
  noteId: string;
  filePath: string;
  fileSizeBytes: number;
  userId?: string | null;
  clientIp?: string;
}): string {
  const payload: FileUploadProofPayload = {
    noteId: input.noteId,
    filePath: input.filePath,
    fileSizeBytes: input.fileSizeBytes,
    userId: input.userId,
    ipHash: input.clientIp ? hashIpForBinding(input.clientIp) : undefined,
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
 * Verify upload proof token (constant-time HMAC + path format + expiry + requester IP binding)
 */
export function verifyFileUploadProof(
  token: string | null | undefined,
  clientIp?: string
): FileUploadProofPayload | null {
  if (!token || token.length > 1024) return null;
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
    if (clientIp) {
      if (!parsed.ipHash || !safeTimingCompare(parsed.ipHash, hashIpForBinding(clientIp))) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface FileAccessTokenPayload {
  noteId: string;
  filePath: string;
  isFinalView: boolean;
  ipHash?: string;
  jti?: string;
  exp: number;
}

/**
 * Sign a short-lived (3 min), IP-bound file access token issued ONLY after successful consume_note
 */
export function signFileAccessToken(input: {
  noteId: string;
  filePath: string;
  isFinalView: boolean;
  clientIp?: string;
}): string {
  const payload: FileAccessTokenPayload = {
    noteId: input.noteId,
    filePath: input.filePath,
    isFinalView: input.isFinalView,
    ipHash: input.clientIp ? hashIpForBinding(input.clientIp) : undefined,
    jti: crypto.randomBytes(10).toString('hex'),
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
 * Verify an IP-bound file access token (used for Signed Download URL & Burn endpoints)
 */
export function verifyFileAccessToken(
  token: string | null | undefined,
  clientIp?: string
): FileAccessTokenPayload | null {
  if (!token || token.length > 1024) return null;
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
    if (clientIp) {
      if (!parsed.ipHash || !safeTimingCompare(parsed.ipHash, hashIpForBinding(clientIp))) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface NoteBurnTokenPayload {
  noteId: string;
  jti: string;
  exp: number;
}

/**
 * Sign a creator-only burn/revoke token allowing the sender to immediately destroy an unread note
 * if they sent the link to the wrong recipient. Never included in the shareable URL.
 */
export function signNoteBurnToken(noteId: string, ttlSeconds: number): string {
  const clampedTtl = Math.min(72 * 3600 + 300, Math.max(300, Math.floor(ttlSeconds)));
  const payload: NoteBurnTokenPayload = {
    noteId,
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + clampedTtl * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `note_burn:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify a creator-only note burn/revoke token (constant-time HMAC + expiry + noteId check).
 */
export function verifyNoteBurnToken(
  token: string | null | undefined,
  expectedNoteId: string
): NoteBurnTokenPayload | null {
  if (!token || token.length > 512) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `note_burn:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return null;
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as NoteBurnTokenPayload;
    if (!parsed.noteId || !parsed.jti || !parsed.exp || Date.now() > parsed.exp) return null;
    if (!safeTimingCompare(parsed.noteId, expectedNoteId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface NoteConsumeTicketPayload {
  noteId: string;
  ipHash: string;
  jti: string;
  exp: number;
}

function hashIpForBinding(ip: string): string {
  return crypto
    .createHmac('sha256', `ip_bind:${getSigningSecret()}`)
    .update((ip || 'unknown').trim().toLowerCase())
    .digest('hex')
    .slice(0, 32);
}

/**
 * Sign a short-lived (30 min), IP-bound, single-use Cryptographic Consume Ticket.
 * Issued ONLY by `getNoteMetadataAction` (Shield Gate) and strictly verified + burned once
 * inside `consumeNoteAction`, blocking direct link-preview bots, stolen-request replays,
 * and blind race-condition consume floods.
 */
export function signNoteConsumeTicket(noteId: string, clientIp: string): string {
  const payload: NoteConsumeTicketPayload = {
    noteId,
    ipHash: hashIpForBinding(clientIp),
    jti: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 30 * 60 * 1000,
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', `note_consume:${getSigningSecret()}`)
    .update(b64)
    .digest('hex');
  return `${b64}.${sig}`;
}

/**
 * Verify an IP-bound Note Consume Ticket (constant-time HMAC + expiry + noteId + IP binding).
 */
export function verifyNoteConsumeTicket(
  token: string | null | undefined,
  expectedNoteId: string,
  clientIp: string
): { valid: boolean; expired?: boolean; payload?: NoteConsumeTicketPayload } {
  if (!token || token.length > 512) return { valid: false };
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return { valid: false };
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', `note_consume:${getSigningSecret()}`)
      .update(b64)
      .digest('hex');
    if (!safeTimingCompare(expected, sig)) return { valid: false };
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as NoteConsumeTicketPayload;
    if (!parsed.noteId || !parsed.jti || !parsed.ipHash || !parsed.exp) return { valid: false };
    if (!safeTimingCompare(parsed.noteId, expectedNoteId)) return { valid: false };
    if (!safeTimingCompare(parsed.ipHash, hashIpForBinding(clientIp))) return { valid: false };
    if (Date.now() > parsed.exp) return { valid: false, expired: true };
    return { valid: true, payload: parsed };
  } catch {
    return { valid: false };
  }
}

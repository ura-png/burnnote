/**
 * Authoritative Client IP Extraction, RFC Validation & Subnet Normalization
 * - Prevents IP spoofing via untrusted client headers (e.g. forged cf-connecting-ip on Vercel).
 * - Rejects invalid IPv4 octets (e.g. 999.999.999.999) and malformed IPv6 strings.
 * - Normalizes IPv4-mapped IPv6 (`::ffff:1.2.3.4` -> `1.2.3.4`) and lowercases IPv6 so bans/limits cannot be bypassed.
 * - Collapses global IPv6 addresses to `/64` prefix for rate-limiting & threat-strike tracking so attackers with
 *   a single `/64` IPv6 block cannot rotate `::1`, `::2`, `::3`... to evade rate limits or auto-bans.
 */

function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const num = Number(part);
    if (num < 0 || num > 255) return false;
  }
  return true;
}

function expandIpv6Groups(raw: string): string[] | null {
  let ip = raw.toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  // Handle IPv4-mapped suffix like ::ffff:192.0.2.1
  if (ip.includes('.')) {
    const lastColon = ip.lastIndexOf(':');
    if (lastColon === -1) return null;
    const v4Part = ip.slice(lastColon + 1);
    if (!isValidIpv4(v4Part)) return null;
    const octets = v4Part.split('.').map(Number);
    const g1 = ((octets[0] << 8) | octets[1]).toString(16);
    const g2 = ((octets[2] << 8) | octets[3]).toString(16);
    ip = `${ip.slice(0, lastColon)}:${g1}:${g2}`;
  }

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  let left: string[] = [];
  let right: string[] = [];

  if (doubleColonParts.length === 2) {
    left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    const groups = [...left, ...Array(missing).fill('0'), ...right];
    if (groups.length !== 8) return null;
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    }
    return groups.map((g) => g.padStart(4, '0'));
  }

  const groups = ip.split(':');
  if (groups.length !== 8) return null;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
  }
  return groups.map((g) => g.padStart(4, '0'));
}

export function normalizeIp(ip: string | null | undefined): string | null {
  if (!ip || typeof ip !== 'string') return null;
  let trimmed = ip.trim().toLowerCase();
  if (!trimmed || trimmed.length > 45) return null;

  // Strip optional brackets around IPv6
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    trimmed = trimmed.slice(1, -1);
  }

  if (isValidIpv4(trimmed)) {
    return trimmed;
  }

  // Strip IPv4-mapped IPv6 prefix `::ffff:a.b.c.d` -> `a.b.c.d`
  if (trimmed.startsWith('::ffff:')) {
    const maybeV4 = trimmed.slice(7);
    if (isValidIpv4(maybeV4)) {
      return maybeV4;
    }
  }

  const groups = expandIpv6Groups(trimmed);
  if (!groups) return null;

  // Detect hex-encoded IPv4-mapped IPv6 `0000:0000:0000:0000:0000:ffff:xxxx:yyyy`
  if (
    groups[0] === '0000' &&
    groups[1] === '0000' &&
    groups[2] === '0000' &&
    groups[3] === '0000' &&
    groups[4] === '0000' &&
    groups[5] === 'ffff'
  ) {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }

  // Loopback IPv6
  if (
    groups[0] === '0000' &&
    groups[1] === '0000' &&
    groups[2] === '0000' &&
    groups[3] === '0000' &&
    groups[4] === '0000' &&
    groups[5] === '0000' &&
    groups[6] === '0000' &&
    groups[7] === '0001'
  ) {
    return '::1';
  }

  // Canonical full 8-group lowercase IPv6 so `2001:db8::1` and `2001:0db8:0:0:0:0:0:1` always compare equal
  return groups.join(':');
}

export function isValidIp(ip: string | null | undefined): ip is string {
  return normalizeIp(ip) !== null;
}

/**
 * Returns whether ADMIN_ALLOWED_IPS is explicitly configured in server environment.
 */
export function isAdminAllowlistConfigured(): boolean {
  return Boolean((process.env.ADMIN_ALLOWED_IPS || '').trim());
}

/**
 * Canonical IP allowlist check for admin routes, admin Server Actions, and admin auto-elevation.
 * Supports IPv4, IPv6 (canonicalized), IPv4-mapped IPv6, and `/64` IPv6 prefixes.
 */
export function isIpAllowedForAdmin(ip: string): boolean {
  const raw = (process.env.ADMIN_ALLOWED_IPS || '').trim();
  if (!raw) return true; // Open when ADMIN_ALLOWED_IPS is not configured
  const allowedEntries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (allowedEntries.length === 0) return true;

  const normClient = normalizeIp(ip);
  if (!normClient) return false; // Never allow unparseable / 'unknown' IP when an allowlist is active
  const clientSubnet = getRateLimitIpKey(normClient);

  for (const entry of allowedEntries) {
    const lowerEntry = entry.toLowerCase();
    if (lowerEntry === normClient) return true;
    if (lowerEntry === clientSubnet) return true;

    // Allow canonical IPv6 comparison for allowlist entries
    const normEntry = normalizeIp(entry);
    if (normEntry && normEntry === normClient) return true;
  }

  return false;
}

/**
 * Returns the canonical rate-limit / abuse-tracking IP key:
 * - For IPv4: exact normalized IPv4 (e.g. `194.44.57.158`)
 * - For IPv6 loopback (`::1`): `::1`
 * - For global IPv6: `/64` subnet prefix (e.g. `2001:0db8:abcd:1234::/64`) to defeat IPv6 address rotation
 */
export function getRateLimitIpKey(ip: string): string {
  const norm = normalizeIp(ip);
  if (!norm) return (ip || 'unknown').trim().toLowerCase() || 'unknown';
  if (isValidIpv4(norm) || norm === '::1') return norm;
  const groups = expandIpv6Groups(norm);
  if (!groups) return norm;
  return `${groups[0]}:${groups[1]}:${groups[2]}:${groups[3]}::/64`;
}

interface HeaderGetter {
  get(name: string): string | null;
}

/**
 * Extract and normalize the real client IP from trusted proxy headers.
 * - On Vercel (`VERCEL === '1'`), strictly trusts `x-vercel-forwarded-for`, then `x-real-ip`, then `x-forwarded-for`.
 * - Only trusts `cf-connecting-ip` when explicitly behind Cloudflare (`TRUST_CLOUDFLARE_HEADERS === 'true'`).
 */
export function extractClientIpFromHeaders(headerList: HeaderGetter): string {
  const isVercel = process.env.VERCEL === '1';
  const trustCloudflare = (process.env.TRUST_CLOUDFLARE_HEADERS || '').trim().toLowerCase() === 'true';

  // 1. Vercel Edge guaranteed header (ONLY trusted when actually running on Vercel — prevents header spoofing elsewhere)
  if (isVercel) {
    const vercelIp = headerList.get('x-vercel-forwarded-for');
    if (vercelIp) {
      const first = normalizeIp(vercelIp.split(',')[0]);
      if (first) return first;
    }
  }

  // 2. Cloudflare guaranteed header (ONLY when explicitly running behind Cloudflare)
  if (trustCloudflare) {
    const cfIp = normalizeIp(headerList.get('cf-connecting-ip'));
    if (cfIp) return cfIp;
  }

  // 3. Reverse proxy x-real-ip (set by Vercel / Nginx)
  const realIp = normalizeIp(headerList.get('x-real-ip'));
  if (realIp) return realIp;

  // 4. Standard x-forwarded-for
  const forwardedFor = headerList.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((p) => p.trim());
    if (isVercel) {
      const firstNorm = normalizeIp(parts[0]);
      if (firstNorm) return firstNorm;
    }
    for (const part of parts) {
      const norm = normalizeIp(part);
      if (norm) return norm;
    }
  }

  return process.env.NODE_ENV === 'production' ? 'unknown' : '127.0.0.1';
}

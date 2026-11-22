/**
 * Authoritative Client IP Extraction & Validation
 * Prevents IP spoofing via untrusted client headers (e.g. forged cf-connecting-ip on Vercel).
 */

export function isValidIp(ip: string | null | undefined): ip is string {
  if (!ip || typeof ip !== 'string') return false;
  const trimmed = ip.trim();
  if (!trimmed || trimmed.length > 45) return false;
  return /^([0-9]{1,3}\.){3}[0-9]{1,3}$|^([0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$/.test(trimmed);
}

interface HeaderGetter {
  get(name: string): string | null;
}

/**
 * Extract the real client IP from trusted proxy headers.
 * - On Vercel (`VERCEL === '1'`), strictly trusts `x-vercel-forwarded-for`, then `x-real-ip`, then `x-forwarded-for`.
 * - Only trusts `cf-connecting-ip` when explicitly behind Cloudflare (`TRUST_CLOUDFLARE_HEADERS === 'true'`).
 */
export function extractClientIpFromHeaders(headerList: HeaderGetter): string {
  const isVercel = process.env.VERCEL === '1';
  const trustCloudflare = (process.env.TRUST_CLOUDFLARE_HEADERS || '').trim().toLowerCase() === 'true';

  // 1. Vercel Edge guaranteed header (cannot be forged by external clients on Vercel)
  const vercelIp = headerList.get('x-vercel-forwarded-for');
  if (vercelIp) {
    const first = vercelIp.split(',')[0]?.trim();
    if (isValidIp(first)) return first;
  }

  // 2. Cloudflare guaranteed header (ONLY when explicitly running behind Cloudflare)
  if (trustCloudflare) {
    const cfIp = headerList.get('cf-connecting-ip')?.trim();
    if (isValidIp(cfIp)) return cfIp;
  }

  // 3. Reverse proxy x-real-ip (set by Vercel / Nginx)
  const realIp = headerList.get('x-real-ip')?.trim();
  if (isValidIp(realIp)) return realIp;

  // 4. Standard x-forwarded-for
  const forwardedFor = headerList.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((p) => p.trim());
    // On Vercel/trusted single proxy, the first IP is the client; fallback scans for first valid IP
    if (isVercel && isValidIp(parts[0])) {
      return parts[0];
    }
    for (const part of parts) {
      if (isValidIp(part)) return part;
    }
  }

  return '127.0.0.1';
}

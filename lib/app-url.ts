import type { NextRequest } from 'next/server';

const DEFAULT_PROD_ORIGIN = 'https://burnnote-vault.vercel.app';
const SAFE_HOST_REGEX = /^[a-z0-9.-]+(:\d{1,5})?$/i;

function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1' || h === '[::1]';
}

/**
 * Returns the configured canonical production app URL (never trailing slash, never localhost in production).
 */
export function getConfiguredProductionOrigin(): string {
  const envUrl = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        !isLocalHostname(parsed.hostname)
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall through to default production origin
    }
  }
  return DEFAULT_PROD_ORIGIN;
}

/**
 * Safely resolves the canonical public origin for auth callbacks, email verification links, and billing redirects.
 * - Uses `x-forwarded-host` / `host` validated against a strict hostname regex (blocks Host Header Injection).
 * - In production (`NODE_ENV === 'production'`), NEVER returns `localhost` or `127.0.0.1` (prevents OAuth/email links pointing to localhost).
 */
export function getCanonicalAppOrigin(req: NextRequest): string {
  const isProd = process.env.NODE_ENV === 'production';

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = req.headers.get('host')?.trim();
  const candidateHost = forwardedHost || hostHeader || '';

  if (candidateHost && SAFE_HOST_REGEX.test(candidateHost)) {
    const hostnameOnly = candidateHost.split(':')[0].toLowerCase();
    if (!isLocalHostname(hostnameOnly)) {
      const rawProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
      const proto = rawProto === 'http' && !isProd ? 'http' : 'https';
      return `${proto}://${candidateHost}`;
    }
    if (!isProd) {
      return `http://${candidateHost}`;
    }
  }

  try {
    const nextOrigin = req.nextUrl.origin.replace(/\/+$/, '');
    const parsed = new URL(nextOrigin);
    if (!isProd || !isLocalHostname(parsed.hostname)) {
      return parsed.origin;
    }
  } catch {
    // Fall through
  }

  return getConfiguredProductionOrigin();
}

/**
 * Resolves the publicly reachable origin for server-to-server IPN webhooks (never localhost).
 */
export function getIpnCallbackOrigin(req: NextRequest): string {
  const origin = getCanonicalAppOrigin(req);
  try {
    const parsed = new URL(origin);
    if (!isLocalHostname(parsed.hostname)) {
      return parsed.origin;
    }
  } catch {}
  return getConfiguredProductionOrigin();
}

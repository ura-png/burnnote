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

function isTrustedProductionHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  try {
    const configuredHost = new URL(getConfiguredProductionOrigin()).hostname.toLowerCase();
    if (h === configuredHost) return true;
  } catch {}
  return h === 'burnnote-vault.vercel.app';
}

/**
 * Safely resolves the canonical public origin for auth callbacks, email verification links, and billing redirects.
 * - Blocks Host Header Injection / Password Reset Poisoning by verifying the hostname against our trusted production domains.
 * - In production (`NODE_ENV === 'production'`), NEVER returns `localhost`, `127.0.0.1`, or an untrusted third-party host.
 */
export function getCanonicalAppOrigin(req: NextRequest): string {
  const isProd = process.env.NODE_ENV === 'production';

  const hostHeader = req.headers.get('host')?.trim();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const candidateHost = hostHeader || forwardedHost || '';

  if (candidateHost && SAFE_HOST_REGEX.test(candidateHost)) {
    const hostnameOnly = candidateHost.split(':')[0].toLowerCase();
    if (!isProd && isLocalHostname(hostnameOnly)) {
      return `http://${candidateHost}`;
    }
    if (isTrustedProductionHostname(hostnameOnly)) {
      // Never echo an arbitrary client-supplied port in production canonical origins (blocks port-injection poisoning)
      return `https://${hostnameOnly}`;
    }
  }

  if (!isProd) {
    try {
      const nextOrigin = req.nextUrl.origin.replace(/\/+$/, '');
      const parsed = new URL(nextOrigin);
      if (isLocalHostname(parsed.hostname)) {
        return parsed.origin;
      }
    } catch {}
  }

  return getConfiguredProductionOrigin();
}

/**
 * Resolves the publicly reachable origin for server-to-server IPN webhooks.
 * Strictly returns the configured production origin so `X-Forwarded-Host` can NEVER hijack payment webhooks.
 */
export function getIpnCallbackOrigin(_req?: NextRequest): string {
  return getConfiguredProductionOrigin();
}

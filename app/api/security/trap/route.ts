import { NextRequest, NextResponse } from 'next/server';
import {
  extractClientIpFromHeaders,
  isAdminAllowlistConfigured,
  isIpAllowedForAdmin,
} from '@/lib/client-ip';
import {
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
  shouldLogSecurityEvent,
} from '@/lib/rate-limit-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PASSIVE_SUBRESOURCE_DESTS = new Set([
  'image',
  'style',
  'script',
  'font',
  'audio',
  'video',
  'iframe',
  'object',
  'embed',
  'track',
]);

/**
 * Active Honeypot Trap Endpoint
 * Triggered via middleware rewrite whenever an automated vulnerability scanner probes classic
 * exploit paths (/.env, /.git/config, /wp-login.php, /phpmyadmin, /xmlrpc.php, /backup.sql, etc.).
 * Instantly auto-bans the offending IP/IPv6-subnet for 24 hours and returns a stealth 404.
 *
 * Cross-Site Self-DoS Defense:
 * If a malicious third-party website embeds `<img src="https://burnnote-vault.vercel.app/.env">`,
 * modern browsers send `Sec-Fetch-Site: cross-site` + passive `Sec-Fetch-Dest: image`.
 * We detect this and return stealth 404 WITHOUT banning the innocent victim's IP!
 */
async function handleHoneypotTrap(req: NextRequest) {
  const clientIp = extractClientIpFromHeaders(req.headers);
  const rawPath = (req.nextUrl.searchParams.get('path') || req.nextUrl.pathname || '')
    .replace(/[\r\n\t]+/g, '')
    .slice(0, 120);

  const secFetchSite = (req.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  const secFetchDest = (req.headers.get('sec-fetch-dest') || '').trim().toLowerCase();
  const isCrossSiteSubresource =
    secFetchSite === 'cross-site' && PASSIVE_SUBRESOURCE_DESTS.has(secFetchDest);
  const isProtectedAdminIp = isAdminAllowlistConfigured() && isIpAllowedForAdmin(clientIp);

  if (!isCrossSiteSubresource && !isProtectedAdminIp && !(await isIpBlockedDistributed(clientIp))) {
    await recordThreatStrikeDistributed(clientIp, 'ADMIN_BREACH', true);

    if (isSupabaseConfigured() && shouldLogSecurityEvent(`honeypot:${clientIp}`, 3600_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: clientIp,
          action: 'HONEYPOT_TRAP_TRIGGERED',
          details: `Автоматичний сканер потрапив у пастку [${rawPath}] — IP ${clientIp} миттєво заблоковано на 24 год.`,
        }),
      ]);
    }
  }

  return new NextResponse('Not Found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(req: NextRequest) {
  return handleHoneypotTrap(req);
}

export async function POST(req: NextRequest) {
  return handleHoneypotTrap(req);
}

export async function HEAD(req: NextRequest) {
  return handleHoneypotTrap(req);
}

export async function PUT(req: NextRequest) {
  return handleHoneypotTrap(req);
}

export async function DELETE(req: NextRequest) {
  return handleHoneypotTrap(req);
}

export async function PATCH(req: NextRequest) {
  return handleHoneypotTrap(req);
}

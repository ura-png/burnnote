import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import nextDynamic from 'next/dynamic';
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from '@/lib/crypto-server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { extractClientIpFromHeaders, isIpAllowedForAdmin } from '@/lib/client-ip';
import {
  logUnauthorizedAdminPageAttempt,
  isAdminSessionRevokedDistributed,
  isIpBlockedDistributed,
} from '@/lib/rate-limit-server';

const SecurityTerminalClient = nextDynamic(
  () => import('@/components/SecurityTerminalClient'),
  { ssr: false }
);

export const dynamic = 'force-dynamic';

/**
 * Hardened Admin Security Console (/security)
 * - Strictly requires a signed, short-lived (2h) HttpOnly + SameSite=Strict admin session cookie
 *   OR an active Supabase Auth session with verified server-side role === 'admin'.
 * - Enforces ADMIN_ALLOWED_IPS and distributed session revocation (jti + global kill-switch).
 * - Query-parameter authentication (?key=...) is permanently removed.
 * - Unauthenticated requests are logged to security_logs and return a stealth 404 Not Found.
 */
export default async function SecurityPage() {
  const ip = extractClientIpFromHeaders(headers());
  if (!isIpAllowedForAdmin(ip) || (await isIpBlockedDistributed(ip))) {
    notFound();
  }

  const cookieStore = cookies();
  const sessionToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const adminSession = verifyAdminSession(sessionToken);

  let isAuthorized = false;
  if (adminSession && adminSession.role === 'admin') {
    const revoked = await isAdminSessionRevokedDistributed(adminSession.jti, adminSession.iat);
    isAuthorized = !revoked;
  }

  const totpRequired = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  if (!isAuthorized && !totpRequired) {
    const authUser = await getAuthenticatedSupabaseUser();
    isAuthorized = Boolean(authUser && authUser.isAdmin);
  }

  if (!isAuthorized) {
    try {
      await logUnauthorizedAdminPageAttempt(ip);
    } catch {}
    notFound();
  }

  return <SecurityTerminalClient />;
}

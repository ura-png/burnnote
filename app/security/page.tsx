import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import nextDynamic from 'next/dynamic';
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from '@/lib/crypto-server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { extractClientIpFromHeaders, getRateLimitIpKey, isIpAllowedForAdmin } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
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
 * - Strictly requires a signed, short-lived (2h), IP-bound HttpOnly + SameSite=Strict admin session cookie
 *   issued explicitly through `/security/gate` (ADMIN_SECRET_KEY + optional TOTP MFA).
 * - NEVER auto-grants admin access from an email/Google login session alone (eliminates email-takeover risk).
 * - Enforces ADMIN_ALLOWED_IPS and distributed session revocation (jti + global kill-switch).
 * - Unauthenticated requests are logged to security_logs and return a stealth 404 Not Found.
 */
export default async function SecurityPage() {
  const reqHeaders = headers();
  const ip = extractClientIpFromHeaders(reqHeaders);
  if (!isIpAllowedForAdmin(ip) || (await isIpBlockedDistributed(ip))) {
    notFound();
  }
  const pageAllowed = await checkDistributedRateLimit('security:page', ip, 30, 60);
  if (!pageAllowed) {
    notFound();
  }

  const cookieStore = cookies();
  const sessionToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const adminSession = verifyAdminSession(sessionToken, reqHeaders.get('user-agent'));
  const currentBoundIp = getRateLimitIpKey(ip);

  let isAuthorized = false;
  if (adminSession && adminSession.role === 'admin' && adminSession.ip === currentBoundIp) {
    const revoked = await isAdminSessionRevokedDistributed(adminSession.jti, adminSession.iat);
    isAuthorized = !revoked;
  }

  if (!isAuthorized) {
    // If the visitor is logged into an admin Supabase account, redirect them to `/security/gate`
    // to explicitly authenticate with ADMIN_SECRET_KEY; everyone else gets a stealth 404 Not Found.
    const authUser = await getAuthenticatedSupabaseUser();
    if (authUser && authUser.isAdmin) {
      redirect('/security/gate');
    }
    try {
      await logUnauthorizedAdminPageAttempt(ip);
    } catch {}
    notFound();
  }

  return <SecurityTerminalClient />;
}

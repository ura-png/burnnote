import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import nextDynamic from 'next/dynamic';
import { logUnauthorizedAdminAttemptAction } from '@/app/actions';
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from '@/lib/crypto-server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';

const SecurityTerminalClient = nextDynamic(
  () => import('@/components/SecurityTerminalClient'),
  { ssr: false }
);

export const dynamic = 'force-dynamic';

/**
 * Hardened Admin Security Console (/security)
 * - Strictly requires a signed, short-lived (2h) HttpOnly + SameSite=Strict admin session cookie
 *   OR an active Supabase Auth session with verified server-side role === 'admin'.
 * - Query-parameter authentication (?key=...) is permanently removed.
 * - Unauthenticated requests are logged to security_logs and return a stealth 404 Not Found.
 */
export default async function SecurityPage() {
  const cookieStore = cookies();
  const sessionToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const adminSession = verifyAdminSession(sessionToken);

  let isAuthorized = Boolean(adminSession && adminSession.role === 'admin');
  if (!isAuthorized) {
    const authUser = await getAuthenticatedSupabaseUser();
    isAuthorized = Boolean(authUser && authUser.isAdmin);
  }

  if (!isAuthorized) {
    try {
      await logUnauthorizedAdminAttemptAction();
    } catch {}
    notFound();
  }

  return <SecurityTerminalClient />;
}

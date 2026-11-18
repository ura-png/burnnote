import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import nextDynamic from 'next/dynamic';
import { logUnauthorizedAdminAttemptAction } from '@/app/actions';
import { safeTimingCompare } from '@/lib/crypto-server';

const SecurityTerminalClient = nextDynamic(
  () => import('@/components/SecurityTerminalClient'),
  { ssr: false }
);

interface SecurityPageProps {
  searchParams?: {
    key?: string;
  };
}

export const dynamic = 'force-dynamic';

export default async function SecurityPage({ searchParams }: SecurityPageProps) {
  const adminSecret = process.env.ADMIN_SECRET_KEY;

  if (!adminSecret) {
    notFound();
  }

  const cookieStore = cookies();
  const token = cookieStore.get('burnnote_admin_token')?.value;
  const queryKey = searchParams?.key;

  const isTokenValid = token ? safeTimingCompare(token, adminSecret) : false;
  const isQueryValid = queryKey ? safeTimingCompare(queryKey, adminSecret) : false;
  const isAuthorized = isTokenValid || isQueryValid;

  if (!isAuthorized) {
    try {
      await logUnauthorizedAdminAttemptAction();
    } catch {}
    notFound();
  }

  if (isQueryValid) {
    try {
      cookieStore.set('burnnote_admin_token', adminSecret, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: 4 * 60 * 60, // 4 hours
      });
    } catch {
      // In Next.js Server Components, cookies cannot be set during render
    }
  }

  return <SecurityTerminalClient />;
}

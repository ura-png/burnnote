import { NextResponse } from 'next/server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { resolveEffectiveSubscriptionFromDb, planSlugToPlanType } from '@/lib/billing-server';
import { UserSession } from '@/lib/auth-and-subscription';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return NextResponse.json({ success: true, user: null }, { status: 200, headers: noStoreHeaders });
  }

  const dbSub = await resolveEffectiveSubscriptionFromDb({ userId: authUser.id });
  const effectivePlan =
    authUser.emailConfirmed && dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';

  const effectiveStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' = dbSub.isActive
    ? 'ACTIVE'
    : dbSub.status === 'cancelled'
    ? 'CANCELLED'
    : dbSub.status === 'expired'
    ? 'EXPIRED'
    : 'ACTIVE';

  const user: UserSession = {
    id: authUser.id,
    email: authUser.email,
    emailConfirmed: authUser.emailConfirmed,
    authProvider: authUser.authProvider,
    plan: effectivePlan,
    subscriptionStatus: effectiveStatus,
    planExpiresAt: dbSub.expiresAt,
    billingCycle: 'MONTHLY',
    credits: effectivePlan !== 'FREE' ? 999999 : 50,
  };

  return NextResponse.json({ success: true, user }, { status: 200, headers: noStoreHeaders });
}

import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import {
  getLatestInvoiceFromDb,
  resolveEffectiveSubscriptionFromDb,
} from '@/lib/billing-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const authUser = await getAuthenticatedSupabaseUser();
  const orderIdParam = req.nextUrl.searchParams.get('order_id')?.trim() || null;

  if (!authUser) {
    return NextResponse.json(
      {
        success: true,
        authenticated: false,
        emailConfirmed: false,
        subscription: {
          plan: 'free',
          status: 'active',
          expiresAt: null,
          isActive: false,
        },
        latestInvoice: null,
      },
      { status: 200, headers: noStoreHeaders }
    );
  }

  const [subscription, latestInvoice] = await Promise.all([
    resolveEffectiveSubscriptionFromDb({
      userId: authUser.id,
    }),
    getLatestInvoiceFromDb({
      userId: authUser.id,
      orderId: orderIdParam,
    }),
  ]);

  const effectiveIsActive = authUser.emailConfirmed && subscription.isActive;

  return NextResponse.json(
    {
      success: true,
      authenticated: true,
      emailConfirmed: authUser.emailConfirmed,
      subscription: {
        plan: effectiveIsActive ? subscription.plan : 'free',
        status: subscription.status,
        expiresAt: subscription.expiresAt,
        isActive: effectiveIsActive,
      },
      latestInvoice,
    },
    { status: 200, headers: noStoreHeaders }
  );
}

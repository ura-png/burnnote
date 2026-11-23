import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import {
  getLatestInvoiceFromDb,
  resolveEffectiveSubscriptionFromDb,
} from '@/lib/billing-server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { checkDistributedRateLimit, isIpBlockedDistributed } from '@/lib/rate-limit-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'IP blocked by security policy.' },
      { status: 403, headers: noStoreHeaders }
    );
  }

  const allowed = await checkDistributedRateLimit('billing:status', clientIp, 60, 60);
  if (!allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many billing status requests.' },
      { status: 429, headers: noStoreHeaders }
    );
  }

  const authUser = await getAuthenticatedSupabaseUser();
  const rawOrderId = req.nextUrl.searchParams.get('order_id')?.trim().slice(0, 128) || '';
  const orderIdParam = /^bn_(pro|enterprise)_[A-Za-z0-9_-]{8,32}$/.test(rawOrderId) ? rawOrderId : null;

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

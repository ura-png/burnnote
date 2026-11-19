import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { billingCheckoutSchema } from '@/lib/validations';
import {
  BILLING_PLAN_PRICES_USD,
  NOWPAYMENTS_API_URL,
  checkBillingCheckoutRateLimit,
  hashUserIdForBilling,
} from '@/lib/billing-server';

export const runtime = 'nodejs';

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

function getAppBaseUrl(req: NextRequest): string {
  const origin = req.nextUrl.origin.replace(/\/+$/, '');
  const hostname = req.nextUrl.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return origin;
  }
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && (configured.startsWith('https://') || configured.startsWith('http://'))) {
    return configured;
  }
  return origin;
}

function getIpnBaseUrl(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && (configured.startsWith('https://') || configured.startsWith('http://'))) {
    return configured;
  }
  return req.nextUrl.origin.replace(/\/+$/, '');
}

export async function POST(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  // 1. Enforce application/json Content-Type
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415, headers: noStoreHeaders }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Невалідний JSON у тілі запиту.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // 2. Validate plan ('pro' | 'enterprise')
  const parsed = billingCheckoutSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: 'Невалідний тарифний план. Дозволено лише "pro" або "enterprise".',
      },
      { status: 400, headers: noStoreHeaders }
    );
  }
  const { plan } = parsed.data;
  const amountUsd = BILLING_PLAN_PRICES_USD[plan];

  // 3. Require Authenticated Supabase Auth User with Verified Email
  // Ensures paid Pro/Enterprise subscriptions are permanently bound to `user_id` (`auth.users.id`)
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return NextResponse.json(
      {
        success: false,
        authRequired: true,
        error: 'Увійдіть в акаунт перед оформленням Pro або Enterprise, щоб підписка збереглася за вами.',
      },
      { status: 401, headers: noStoreHeaders }
    );
  }

  if (!authUser.emailConfirmed) {
    return NextResponse.json(
      {
        success: false,
        emailVerificationRequired: true,
        error: 'Підтвердіть вашу електронну пошту перед оформленням платного тарифу.',
      },
      { status: 403, headers: noStoreHeaders }
    );
  }

  // 4. Upstash Rate Limit Check (10 checkout attempts / min)
  const clientIp = extractClientIp(req);
  const isAllowed = await checkBillingCheckoutRateLimit(`user:${authUser.id}`);
  if (!isAllowed) {
    return NextResponse.json(
      {
        success: false,
        rateLimited: true,
        error: 'Забагато запитів на створення інвойсу. Зачекайте 1 хвилину (429).',
      },
      {
        status: 429,
        headers: { ...noStoreHeaders, 'Retry-After': '60' },
      }
    );
  }

  // 5. Verify Server Billing & Database Configuration (fail closed — never mock)
  const apiKey = (process.env.NOWPAYMENTS_API_KEY || '').trim();
  if (!apiKey || apiKey.includes('your_nowpayments')) {
    return NextResponse.json(
      {
        success: false,
        error: 'Крипто-білінг NOWPayments ще не налаштовано на сервері (відсутній NOWPAYMENTS_API_KEY).',
      },
      { status: 503, headers: noStoreHeaders }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        success: false,
        error: 'База даних Supabase недоступна для збереження інвойсу.',
      },
      { status: 503, headers: noStoreHeaders }
    );
  }

  // 6. Bind Invoice strictly to Authenticated Supabase `user_id` + deterministic hash
  const userId = authUser.id;
  const userTokenHash = hashUserIdForBilling(userId);

  // 7. Create Invoice via NOWPayments API
  const appUrl = getAppBaseUrl(req);
  const ipnBaseUrl = getIpnBaseUrl(req);
  const orderId = `bn_${plan}_${nanoid(18)}`;
  const ipnCallbackUrl = `${ipnBaseUrl}/api/billing/webhook/nowpayments`;
  const successUrl = `${appUrl}/pricing?billing=pending&order_id=${encodeURIComponent(orderId)}&plan=${plan}`;
  const cancelUrl = `${appUrl}/pricing?billing=cancelled&order_id=${encodeURIComponent(orderId)}&plan=${plan}`;

  let invoiceData: any;
  try {
    const npRes = await fetch(NOWPAYMENTS_API_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        price_amount: amountUsd,
        price_currency: 'usd',
        order_id: orderId,
        order_description: `BurnNote ${plan.toUpperCase()} Subscription (30 days)`,
        ipn_callback_url: ipnCallbackUrl,
        success_url: successUrl,
        cancel_url: cancelUrl,
      }),
    });

    const npJson = await npRes.json().catch(() => null);
    if (!npRes.ok || !npJson?.invoice_url || !npJson?.id) {
      const providerMsg = npJson?.message || npJson?.error || `HTTP ${npRes.status}`;
      return NextResponse.json(
        {
          success: false,
          error: `Не вдалося створити крипто-інвойс у NOWPayments: ${providerMsg}`,
        },
        { status: 502, headers: noStoreHeaders }
      );
    }

    invoiceData = npJson;
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: `Помилка з'єднання з NOWPayments API: ${err?.message || 'Network error'}`,
      },
      { status: 502, headers: noStoreHeaders }
    );
  }

  // 8. Persist Pending Invoice in `public.payment_invoices` bound to `user_id`
  const providerInvoiceId = String(invoiceData.id);
  const { error: dbErr } = await supabaseAdmin.from('payment_invoices').insert({
    provider: 'nowpayments',
    provider_payment_id: `inv_${providerInvoiceId}`,
    provider_invoice_id: providerInvoiceId,
    order_id: orderId,
    user_token_hash: userTokenHash,
    user_id: userId,
    plan,
    amount_usd: amountUsd,
    status: 'pending',
    raw_payload: invoiceData,
    updated_at: new Date().toISOString(),
  });

  if (dbErr) {
    return NextResponse.json(
      {
        success: false,
        error:
          'Не вдалося зберегти інвойс у БД (переконайтеся, що виконано docs/migration_stage5_auth.sql): ' +
          dbErr.message,
      },
      { status: 500, headers: noStoreHeaders }
    );
  }

  // Audit trail in security_logs (non-blocking)
  supabaseAdmin
    .from('security_logs')
    .insert({
      ip_address: clientIp,
      action: 'BILLING_INVOICE_CREATED',
      details: `Створено крипто-інвойс NOWPayments [${orderId}] на план ${plan.toUpperCase()} ($${amountUsd}).`,
    })
    .then(() => {}, () => {});

  return NextResponse.json(
    {
      success: true,
      invoice_url: String(invoiceData.invoice_url),
      invoice_id: providerInvoiceId,
      order_id: orderId,
      plan,
      amount_usd: amountUsd,
    },
    { status: 200, headers: noStoreHeaders }
  );
}

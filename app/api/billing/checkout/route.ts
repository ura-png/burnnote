import { NextRequest, NextResponse } from 'next/server';
import { nanoid } from 'nanoid';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { getAuthenticatedSupabaseUser } from '@/lib/supabase-server';
import { billingCheckoutSchema, hasForbiddenPrototypeKeys } from '@/lib/validations';
import {
  BILLING_PLAN_PRICES_USD,
  NOWPAYMENTS_API_URL,
  checkBillingCheckoutRateLimit,
  hashUserIdForBilling,
} from '@/lib/billing-server';
import { getCanonicalAppOrigin, getIpnCallbackOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  claimOnceDistributed,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

export const runtime = 'nodejs';

function extractClientIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
}

function getAppBaseUrl(req: NextRequest): string {
  return getCanonicalAppOrigin(req);
}

function getIpnBaseUrl(req: NextRequest): string {
  return getIpnCallbackOrigin(req);
}

function isSafeNowPaymentsInvoiceUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || rawUrl.length > 1024) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'nowpayments.io' || host.endsWith('.nowpayments.io');
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const clientIp = extractClientIp(req);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers: noStoreHeaders }
    );
  }

  // 1. Enforce application/json Content-Type
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415, headers: noStoreHeaders }
    );
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json(
      { success: false, error: 'Запит занадто великий.' },
      { status: 413, headers: noStoreHeaders }
    );
  }

  let rawBody: unknown;
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > 4096) {
      return NextResponse.json(
        { success: false, error: 'Запит занадто великий.' },
        { status: 413, headers: noStoreHeaders }
      );
    }
    rawBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { success: false, error: 'Невалідний JSON у тілі запиту.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  if (hasForbiddenPrototypeKeys(rawBody)) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json(
      { success: false, error: 'Заборонена структура запиту.' },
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

  // 4. Distributed Rate Limit Check (5 checkout attempts / min + 20 / hour per user AND per IP)
  const [userAllowed, ipAllowed] = await Promise.all([
    checkBillingCheckoutRateLimit(`user:${authUser.id}`),
    checkBillingCheckoutRateLimit(`ip:${clientIp}`),
  ]);
  if (!userAllowed || !ipAllowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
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

  // 4B. 15-second per-user invoice creation cooldown (stops orphan invoice flooding / API quota exhaustion)
  const cooldownAllowed = await claimOnceDistributed(`checkout_cooldown:${authUser.id}`, 15);
  if (!cooldownAllowed) {
    return NextResponse.json(
      {
        success: false,
        rateLimited: true,
        error: 'Зачекайте 15 секунд перед створенням нового платіжного рахунку.',
      },
      {
        status: 429,
        headers: { ...noStoreHeaders, 'Retry-After': '15' },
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
      signal: AbortSignal.timeout(10_000),
    });

    const npJson = await npRes.json().catch(() => null);
    if (!npRes.ok || !isSafeNowPaymentsInvoiceUrl(npJson?.invoice_url) || !npJson?.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Не вдалося створити крипто-інвойс у платіжного провайдера. Спробуйте пізніше.',
        },
        { status: 502, headers: noStoreHeaders }
      );
    }

    invoiceData = npJson;
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Тимчасова помилка з’єднання з платіжним провайдером. Спробуйте пізніше.',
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
        error: 'Не вдалося зберегти інвойс. Спробуйте пізніше.',
      },
      { status: 500, headers: noStoreHeaders }
    );
  }

  // Audit trail in security_logs (awaited so Vercel Serverless never drops billing logs)
  await Promise.allSettled([
    supabaseAdmin.from('security_logs').insert({
      ip_address: clientIp,
      action: 'BILLING_INVOICE_CREATED',
      details: `Створено крипто-інвойс NOWPayments [${orderId}] на план ${plan.toUpperCase()} ($${amountUsd}).`,
    }),
  ]);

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

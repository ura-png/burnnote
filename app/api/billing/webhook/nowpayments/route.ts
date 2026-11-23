import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import {
  BILLING_PLAN_PRICES_USD,
  SUBSCRIPTION_DURATION_DAYS,
  computeUpgradedSubscriptionState,
  mapNowPaymentsStatus,
  verifyNowPaymentsSignature,
  type BillingPlanSlug,
} from '@/lib/billing-server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  claimOnceDistributed,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
  shouldLogSecurityEvent,
} from '@/lib/rate-limit-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';

export const runtime = 'nodejs';

function extractClientIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
}

export async function POST(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

  const clientIp = extractClientIp(req);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'IP blocked by security policy.' },
      { status: 403, headers: noStoreHeaders }
    );
  }

  const webhookAllowed = await checkDistributedRateLimit('billing:webhook', clientIp, 30, 60);
  if (!webhookAllowed) {
    return NextResponse.json(
      { success: false, error: 'Too many webhook requests.' },
      { status: 429, headers: noStoreHeaders }
    );
  }

  // 1. Fail closed if IPN secret or Supabase is not configured
  const ipnSecret = (process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
  if (!ipnSecret || ipnSecret.includes('your_nowpayments')) {
    return NextResponse.json(
      { success: false, error: 'NOWPAYMENTS_IPN_SECRET is not configured on server.' },
      { status: 503, headers: noStoreHeaders }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { success: false, error: 'Database unavailable.' },
      { status: 503, headers: noStoreHeaders }
    );
  }

  // 2. Require x-nowpayments-sig header
  const sigHeader = req.headers.get('x-nowpayments-sig');
  if (!sigHeader || sigHeader.length > 256) {
    return NextResponse.json(
      { success: false, error: 'Missing or invalid x-nowpayments-sig header.' },
      { status: 401, headers: noStoreHeaders }
    );
  }

  // 3. Enforce 32 KB max webhook payload size & parse JSON
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 32_768) {
    return NextResponse.json(
      { success: false, error: 'Webhook payload too large.' },
      { status: 413, headers: noStoreHeaders }
    );
  }

  let payload: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > 32_768) {
      return NextResponse.json(
        { success: false, error: 'Webhook payload too large.' },
        { status: 413, headers: noStoreHeaders }
      );
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasForbiddenPrototypeKeys(parsed)) {
      await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
      return NextResponse.json(
        { success: false, error: 'Invalid webhook payload object.' },
        { status: 400, headers: noStoreHeaders }
      );
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: 'Malformed JSON body.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // 4. Cryptographic HMAC-SHA512 Verification (sorted keys + crypto.timingSafeEqual)
  const isValidSig = verifyNowPaymentsSignature(payload, sigHeader, ipnSecret);
  if (!isValidSig) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    if (shouldLogSecurityEvent(`webhook:invalidsig:${clientIp}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: clientIp,
          action: 'BILLING_WEBHOOK_INVALID_SIG',
          details: 'Відхилено вебхук NOWPayments із невалідним HMAC-SHA512 підписом (x-nowpayments-sig).',
        }),
      ]);
    }

    return NextResponse.json(
      { success: false, error: 'Invalid HMAC-SHA512 signature.' },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const paymentId = payload.payment_id !== undefined && payload.payment_id !== null
    ? String(payload.payment_id).trim().slice(0, 128)
    : null;
  const invoiceId = payload.invoice_id !== undefined && payload.invoice_id !== null
    ? String(payload.invoice_id).trim().slice(0, 128)
    : null;
  const orderId = payload.order_id !== undefined && payload.order_id !== null
    ? String(payload.order_id).trim().slice(0, 128)
    : null;
  const rawPaymentStatus = String(payload.payment_status || '').trim().slice(0, 64);

  if (!paymentId && !orderId && !invoiceId) {
    return NextResponse.json(
      { success: false, error: 'Webhook missing payment_id / order_id / invoice_id.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // 5. Find matching invoice in `public.payment_invoices`
  let invoice: any = null;

  if (paymentId) {
    const { data } = await supabaseAdmin
      .from('payment_invoices')
      .select('*')
      .eq('provider_payment_id', paymentId)
      .maybeSingle();
    if (data) invoice = data;
  }

  if (!invoice && orderId) {
    const { data } = await supabaseAdmin
      .from('payment_invoices')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (data) invoice = data;
  }

  if (!invoice && invoiceId) {
    const { data } = await supabaseAdmin
      .from('payment_invoices')
      .select('*')
      .eq('provider_invoice_id', invoiceId)
      .maybeSingle();
    if (data) invoice = data;
  }

  if (!invoice) {
    return NextResponse.json(
      { success: false, error: 'Invoice not found.' },
      { status: 404, headers: noStoreHeaders }
    );
  }

  // 6. Strict Idempotency Guard — already finished invoices must NEVER re-credit or alter expiry
  if (invoice.status === 'finished') {
    return NextResponse.json(
      { success: true, idempotent: true, status: 'finished' },
      { status: 200, headers: noStoreHeaders }
    );
  }

  const mappedStatus = mapNowPaymentsStatus(rawPaymentStatus);
  const nowIso = new Date().toISOString();
  const nextProviderPaymentId = paymentId || invoice.provider_payment_id;

  // 7. Handle Non-Final Status Updates (pending / confirming / failed / expired)
  if (mappedStatus !== 'finished') {
    const { error: updErr } = await supabaseAdmin
      .from('payment_invoices')
      .update({
        status: mappedStatus,
        provider_payment_id: nextProviderPaymentId,
        raw_payload: payload,
        updated_at: nowIso,
      })
      .eq('id', invoice.id)
      .neq('status', 'finished');

    if (updErr) {
      return NextResponse.json(
        { success: false, error: 'Failed to update invoice status.' },
        { status: 500, headers: noStoreHeaders }
      );
    }

    return NextResponse.json(
      { success: true, status: mappedStatus },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // 8. Final Activation (`finished` or configured `confirmed`):
  // Reject stale webhook replay for invoices older than 14 days
  if (invoice.created_at) {
    const invoiceAgeMs = Date.now() - new Date(invoice.created_at).getTime();
    if (Number.isFinite(invoiceAgeMs) && invoiceAgeMs > 14 * 24 * 60 * 60 * 1000) {
      return NextResponse.json(
        { success: false, error: 'Invoice is too old for automated activation.' },
        { status: 400, headers: noStoreHeaders }
      );
    }
  }

  const invoicePlanKey: BillingPlanSlug =
    String(invoice.plan).toLowerCase() === 'enterprise' ? 'enterprise' : 'pro';
  const minCatalogPriceUsd = BILLING_PLAN_PRICES_USD[invoicePlanKey];
  const expectedUsd = Math.max(Number(invoice.amount_usd || 0), minCatalogPriceUsd);

  // Fail-closed currency & USD amount verification on final activation
  const reportedCurrency = String(payload.price_currency || '').trim().toLowerCase();
  if (reportedCurrency !== 'usd') {
    return NextResponse.json(
      { success: false, error: 'Missing or unexpected price_currency in webhook payload.' },
      { status: 400, headers: noStoreHeaders }
    );
  }
  const reportedUsd = Number(payload.price_amount);
  if (
    payload.price_amount === undefined ||
    payload.price_amount === null ||
    !Number.isFinite(reportedUsd) ||
    reportedUsd + 0.01 < expectedUsd
  ) {
    return NextResponse.json(
      { success: false, error: 'Missing or underpaid price_amount in webhook payload.' },
      { status: 400, headers: noStoreHeaders }
    );
  }
  // Fail-closed on-chain crypto paid verification: whenever pay_amount > 0, actually_paid MUST cover >= 98%
  if (payload.pay_amount !== undefined && payload.pay_amount !== null) {
    const payAmount = Number(payload.pay_amount);
    if (Number.isFinite(payAmount) && payAmount > 0) {
      const actuallyPaid = Number(payload.actually_paid);
      if (
        payload.actually_paid === undefined ||
        payload.actually_paid === null ||
        !Number.isFinite(actuallyPaid) ||
        actuallyPaid < payAmount * 0.98
      ) {
        return NextResponse.json(
          { success: false, error: 'Missing or underpaid cryptocurrency transaction rejected.' },
          { status: 400, headers: noStoreHeaders }
        );
      }
    }
  }

  // Distributed atomic idempotency lock (defense-in-depth alongside Postgres conditional update)
  const webhookLockClaimed = await claimOnceDistributed(`nowpayments_finish:${invoice.id}`, 3600);
  if (!webhookLockClaimed) {
    return NextResponse.json(
      { success: true, idempotent: true, status: 'finished' },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // Atomic conditional claim: ONLY ONE concurrent webhook can transition status != 'finished' -> 'finished'
  const { data: claimedInvoice, error: claimErr } = await supabaseAdmin
    .from('payment_invoices')
    .update({
      status: 'finished',
      provider_payment_id: nextProviderPaymentId,
      raw_payload: payload,
      updated_at: nowIso,
    })
    .eq('id', invoice.id)
    .neq('status', 'finished')
    .select('*')
    .maybeSingle();

  if (claimErr) {
    return NextResponse.json(
      { success: false, error: 'Failed to finalize invoice.' },
      { status: 500, headers: noStoreHeaders }
    );
  }

  if (!claimedInvoice) {
    return NextResponse.json(
      { success: true, idempotent: true, status: 'finished' },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // 9. Activate or Extend Subscription in `public.subscriptions` (+30 days, prorated on tier change)
  const { data: existingSub } = await supabaseAdmin
    .from('subscriptions')
    .select('plan, status, expires_at, user_id')
    .eq('user_token_hash', claimedInvoice.user_token_hash)
    .maybeSingle();

  const computedSub = computeUpgradedSubscriptionState({
    existingPlan: existingSub?.plan,
    existingStatus: existingSub?.status,
    existingExpiresAt: existingSub?.expires_at,
    paidPlan: (String(claimedInvoice.plan).toLowerCase() === 'enterprise' ? 'enterprise' : 'pro') as BillingPlanSlug,
    durationDays: SUBSCRIPTION_DURATION_DAYS,
  });
  const finalPlan = computedSub.plan;
  const newExpiresAt = computedSub.expiresAt;

  const { error: subErr } = await supabaseAdmin
    .from('subscriptions')
    .upsert(
      {
        user_token_hash: claimedInvoice.user_token_hash,
        user_id: claimedInvoice.user_id || existingSub?.user_id || null,
        plan: finalPlan,
        status: 'active',
        expires_at: newExpiresAt,
        updated_at: nowIso,
      },
      { onConflict: 'user_token_hash' }
    );

  if (subErr) {
    // Roll back invoice status to 'confirming' so NOWPayments automatic retry can complete activation
    try {
      await supabaseAdmin
        .from('payment_invoices')
        .update({ status: 'confirming', updated_at: new Date().toISOString() })
        .eq('id', invoice.id);
    } catch {}
    return NextResponse.json(
      { success: false, error: 'Failed to activate subscription.' },
      { status: 500, headers: noStoreHeaders }
    );
  }

  const linkedUserId = claimedInvoice.user_id || existingSub?.user_id || null;
  if (linkedUserId) {
    try {
      await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: linkedUserId,
            plan: finalPlan,
            plan_expires_at: newExpiresAt,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
    } catch {}

    try {
      await supabaseAdmin
        .from('users')
        .update({
          plan: finalPlan.toUpperCase(),
          subscription_status: 'ACTIVE',
          plan_expires_at: newExpiresAt,
          billing_cycle: 'MONTHLY',
          updated_at: nowIso,
        })
        .eq('id', linkedUserId);
    } catch {}
  }

  await Promise.allSettled([
    supabaseAdmin.from('security_logs').insert({
      ip_address: clientIp,
      action: 'CRYPTO_SUBSCRIPTION_ACTIVATED',
      details: `NOWPayments IPN підтверджено [${claimedInvoice.order_id || claimedInvoice.id}]: активовано тариф ${finalPlan.toUpperCase()} до ${newExpiresAt}.`,
    }),
  ]);

  return NextResponse.json(
    {
      success: true,
      status: 'finished',
      plan: finalPlan,
      expires_at: newExpiresAt,
    },
    { status: 200, headers: noStoreHeaders }
  );
}

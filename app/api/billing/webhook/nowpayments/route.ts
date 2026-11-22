import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import {
  SUBSCRIPTION_DURATION_DAYS,
  mapNowPaymentsStatus,
  verifyNowPaymentsSignature,
} from '@/lib/billing-server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
  shouldLogSecurityEvent,
} from '@/lib/rate-limit-server';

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
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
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
      supabaseAdmin
        .from('security_logs')
        .insert({
          ip_address: clientIp,
          action: 'BILLING_WEBHOOK_INVALID_SIG',
          details: 'Відхилено вебхук NOWPayments із невалідним HMAC-SHA512 підписом (x-nowpayments-sig).',
        })
        .then(() => {}, () => {});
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
        { success: false, error: 'Failed to update invoice status: ' + updErr.message },
        { status: 500, headers: noStoreHeaders }
      );
    }

    return NextResponse.json(
      { success: true, status: mappedStatus },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // 8. Final Activation (`finished` or configured `confirmed`):
  if (payload.price_currency && String(payload.price_currency).toLowerCase() !== 'usd') {
    return NextResponse.json(
      { success: false, error: 'Unexpected price_currency in webhook payload.' },
      { status: 400, headers: noStoreHeaders }
    );
  }
  if (payload.price_amount !== undefined && payload.price_amount !== null) {
    const reportedUsd = Number(payload.price_amount);
    const expectedUsd = Number(invoice.amount_usd);
    if (!Number.isFinite(reportedUsd) || reportedUsd + 0.01 < expectedUsd) {
      return NextResponse.json(
        { success: false, error: 'Reported payment amount is lower than invoice amount.' },
        { status: 400, headers: noStoreHeaders }
      );
    }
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
      { success: false, error: 'Failed to finalize invoice: ' + claimErr.message },
      { status: 500, headers: noStoreHeaders }
    );
  }

  if (!claimedInvoice) {
    return NextResponse.json(
      { success: true, idempotent: true, status: 'finished' },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // 9. Activate or Extend Subscription in `public.subscriptions` (+30 days)
  const { data: existingSub } = await supabaseAdmin
    .from('subscriptions')
    .select('plan, status, expires_at, user_id')
    .eq('user_token_hash', claimedInvoice.user_token_hash)
    .maybeSingle();

  const nowMs = Date.now();
  const existingExpMs =
    existingSub?.status === 'active' && existingSub?.expires_at
      ? new Date(existingSub.expires_at).getTime()
      : 0;
  const baseMs = existingExpMs > nowMs ? existingExpMs : nowMs;
  const newExpiresAt = new Date(baseMs + SUBSCRIPTION_DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { error: subErr } = await supabaseAdmin
    .from('subscriptions')
    .upsert(
      {
        user_token_hash: claimedInvoice.user_token_hash,
        user_id: claimedInvoice.user_id || existingSub?.user_id || null,
        plan: claimedInvoice.plan,
        status: 'active',
        expires_at: newExpiresAt,
        updated_at: nowIso,
      },
      { onConflict: 'user_token_hash' }
    );

  if (subErr) {
    return NextResponse.json(
      { success: false, error: 'Failed to activate subscription: ' + subErr.message },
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
            plan: String(claimedInvoice.plan).toLowerCase(),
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
          plan: String(claimedInvoice.plan).toUpperCase(),
          subscription_status: 'ACTIVE',
          plan_expires_at: newExpiresAt,
          billing_cycle: 'MONTHLY',
          updated_at: nowIso,
        })
        .eq('id', linkedUserId);
    } catch {}
  }

  supabaseAdmin
    .from('security_logs')
    .insert({
      ip_address: clientIp,
      action: 'CRYPTO_SUBSCRIPTION_ACTIVATED',
      details: `NOWPayments IPN підтверджено [${claimedInvoice.order_id || claimedInvoice.id}]: активовано тариф ${String(claimedInvoice.plan).toUpperCase()} до ${newExpiresAt}.`,
    })
    .then(() => {}, () => {});

  return NextResponse.json(
    {
      success: true,
      status: 'finished',
      plan: claimedInvoice.plan,
      expires_at: newExpiresAt,
    },
    { status: 200, headers: noStoreHeaders }
  );
}

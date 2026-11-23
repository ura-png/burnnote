import crypto from 'crypto';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { PLAN_LIMITS, PlanType } from '@/lib/auth-and-subscription';
import { checkDistributedRateLimit } from '@/lib/rate-limit-server';

export const BILLING_TOKEN_COOKIE = 'burnnote_billing_token';
export const NOWPAYMENTS_API_URL = 'https://api.nowpayments.io/v1/invoice';
export const SUBSCRIPTION_DURATION_DAYS = 30;

export type BillingPlanSlug = 'pro' | 'enterprise';
export type InvoiceStatus = 'pending' | 'confirming' | 'finished' | 'failed' | 'expired';

export const BILLING_PLAN_PRICES_USD: Record<BillingPlanSlug, number> = {
  pro: PLAN_LIMITS.PRO.priceMonthlyUsd, // 4.99 USD / 30 days
  enterprise: PLAN_LIMITS.ENTERPRISE.priceMonthlyUsd, // 24.99 USD / 30 days
};

export interface DbSubscriptionRecord {
  plan: 'free' | 'pro' | 'enterprise';
  status: 'active' | 'expired' | 'cancelled';
  expiresAt: string | null;
  isActive: boolean;
  userTokenHash: string | null;
}

export interface DbInvoiceSummary {
  id: string;
  orderId: string | null;
  providerPaymentId: string | null;
  plan: BillingPlanSlug;
  amountUsd: number;
  status: InvoiceStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * Deterministic SHA-256 hash of a session/user identifier so raw tokens are never stored in DB.
 */
export function computeUserTokenHash(rawIdentifier: string): string {
  return crypto.createHash('sha256').update(rawIdentifier).digest('hex');
}

export function hashUserIdForBilling(userId: string): string {
  return computeUserTokenHash(`uid:${userId}`);
}

export function hashBillingCookieToken(cookieToken: string): string {
  return computeUserTokenHash(`tok:${cookieToken}`);
}

/**
 * Generate a 256-bit cryptographically random anonymous billing session token.
 */
export function generateBillingToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function isValidBillingToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && /^[a-f0-9]{64}$/i.test(token);
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_SORT_DEPTH = 12;

/**
 * Recursively sort object keys alphabetically as required by NOWPayments IPN HMAC-SHA512 spec.
 * Guards against stack-overflow DoS via deep nesting and strips prototype-pollution keys.
 */
export function sortObjectKeysRecursively(value: unknown, depth = 0): unknown {
  if (depth > MAX_SORT_DEPTH) {
    throw new Error('Webhook payload exceeds maximum allowed nesting depth.');
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysRecursively(item, depth + 1));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .filter((key) => !FORBIDDEN_KEYS.has(key))
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortObjectKeysRecursively(record[key], depth + 1);
        return acc;
      }, {});
  }
  return value;
}

/**
 * Safely calculates the resulting plan and expiration timestamp when a paid invoice completes.
 * - Prevents the Pro->Enterprise stacking exploit (buying 11 months of cheap PRO then 1 month of ENTERPRISE
 *   can NO LONGER convert 330 PRO days into 330 full ENTERPRISE days; remaining value is prorated by USD price ratio).
 * - Prevents accidental downgrades if an active ENTERPRISE subscriber pays for a PRO invoice (converts paid PRO
 *   credit proportionally into extra ENTERPRISE days while preserving ENTERPRISE tier).
 */
export function computeUpgradedSubscriptionState(params: {
  existingPlan?: string | null;
  existingStatus?: string | null;
  existingExpiresAt?: string | null;
  paidPlan: BillingPlanSlug;
  durationDays?: number;
  nowMs?: number;
}): { plan: BillingPlanSlug; expiresAt: string } {
  const nowMs = params.nowMs ?? Date.now();
  const durationMs = (params.durationDays ?? SUBSCRIPTION_DURATION_DAYS) * 24 * 60 * 60 * 1000;
  const paidPlan: BillingPlanSlug = params.paidPlan === 'enterprise' ? 'enterprise' : 'pro';

  const existingPlanRaw = String(params.existingPlan || 'free').toLowerCase();
  const existingExpMs =
    params.existingStatus === 'active' && params.existingExpiresAt
      ? new Date(params.existingExpiresAt).getTime()
      : 0;
  const remainingMs = existingExpMs > nowMs ? existingExpMs - nowMs : 0;

  // No active remaining paid time: start fresh from now
  if (remainingMs <= 0 || (existingPlanRaw !== 'pro' && existingPlanRaw !== 'enterprise')) {
    return {
      plan: paidPlan,
      expiresAt: new Date(nowMs + durationMs).toISOString(),
    };
  }

  const MAX_STACKED_MS = 5 * 365 * 24 * 60 * 60 * 1000;
  // Same-tier renewal: stack directly onto remaining active time (capped at 5 years)
  if (existingPlanRaw === paidPlan) {
    return {
      plan: paidPlan,
      expiresAt: new Date(nowMs + Math.min(MAX_STACKED_MS, remainingMs + durationMs)).toISOString(),
    };
  }

  const proPrice = BILLING_PLAN_PRICES_USD.pro;
  const entPrice = BILLING_PLAN_PRICES_USD.enterprise;

  // Upgrade (PRO -> ENTERPRISE): prorate remaining PRO time into ENTERPRISE value + full newly purchased duration
  if (existingPlanRaw === 'pro' && paidPlan === 'enterprise') {
    const proratedRemainingMs = Math.round(remainingMs * (proPrice / entPrice));
    return {
      plan: 'enterprise',
      expiresAt: new Date(nowMs + Math.min(MAX_STACKED_MS, proratedRemainingMs + durationMs)).toISOString(),
    };
  }

  // Active ENTERPRISE user paid for a PRO invoice: keep ENTERPRISE tier & add prorated ENTERPRISE days
  const proratedPaidMs = Math.round(durationMs * (proPrice / entPrice));
  return {
    plan: 'enterprise',
    expiresAt: new Date(nowMs + Math.min(MAX_STACKED_MS, remainingMs + proratedPaidMs)).toISOString(),
  };
}

/**
 * Verify NOWPayments IPN webhook signature (`x-nowpayments-sig`) using HMAC-SHA512
 * over the recursively key-sorted JSON payload and constant-time comparison (`crypto.timingSafeEqual`).
 */
export function verifyNowPaymentsSignature(
  payload: Record<string, unknown>,
  signatureHeader: string | null | undefined,
  ipnSecret: string
): boolean {
  if (!signatureHeader || !ipnSecret) return false;
  const receivedSig = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(receivedSig)) {
    return false;
  }

  try {
    const sortedPayload = sortObjectKeysRecursively(payload);
    const canonicalJson = JSON.stringify(sortedPayload);
    const expectedSig = crypto
      .createHmac('sha512', ipnSecret.trim())
      .update(canonicalJson)
      .digest('hex')
      .toLowerCase();

    const bufExpected = Buffer.from(expectedSig, 'utf8');
    const bufReceived = Buffer.from(receivedSig, 'utf8');
    if (bufExpected.length !== bufReceived.length) {
      return false;
    }
    return crypto.timingSafeEqual(bufExpected, bufReceived);
  } catch {
    return false;
  }
}

/**
 * Map NOWPayments `payment_status` into BurnNote's normalized invoice status.
 * If `NOWPAYMENTS_ACTIVATE_ON_CONFIRMED === 'true'`, `'confirmed'` also activates the subscription.
 */
export function mapNowPaymentsStatus(rawStatus: string | null | undefined): InvoiceStatus {
  const normalized = String(rawStatus || '').trim().toLowerCase();
  const activateOnConfirmed = (process.env.NOWPAYMENTS_ACTIVATE_ON_CONFIRMED || 'false').trim().toLowerCase() === 'true';

  switch (normalized) {
    case 'finished':
      return 'finished';
    case 'confirmed':
      return activateOnConfirmed ? 'finished' : 'confirming';
    case 'confirming':
    case 'sending':
      return 'confirming';
    case 'waiting':
      return 'pending';
    case 'expired':
      return 'expired';
    case 'failed':
    case 'refunded':
    case 'partially_paid':
      return 'failed';
    default:
      return 'pending';
  }
}

export function planSlugToPlanType(slug: string | null | undefined): PlanType {
  const normalized = String(slug || '').trim().toLowerCase();
  if (normalized === 'enterprise') return 'ENTERPRISE';
  if (normalized === 'pro') return 'PRO';
  return 'FREE';
}

export function planTypeToSlug(plan: PlanType): 'free' | 'pro' | 'enterprise' {
  if (plan === 'ENTERPRISE') return 'enterprise';
  if (plan === 'PRO') return 'pro';
  return 'free';
}

function getTierRank(plan: 'free' | 'pro' | 'enterprise'): number {
  if (plan === 'enterprise') return 2;
  if (plan === 'pro') return 1;
  return 0;
}

/**
 * Authoritative server-side lookup of a user's active subscription directly from Supabase DB.
 * Reads `public.subscriptions` (by `user_id` or `user_token_hash`) and `public.profiles` (by `id`).
 * Never trusts client-supplied or stale cookie plan values.
 */
export async function resolveEffectiveSubscriptionFromDb(params: {
  userId?: string | null;
  billingToken?: string | null;
}): Promise<DbSubscriptionRecord> {
  const candidateHashes: string[] = [];
  if (params.userId) {
    candidateHashes.push(hashUserIdForBilling(params.userId));
  }
  if (isValidBillingToken(params.billingToken)) {
    candidateHashes.push(hashBillingCookieToken(params.billingToken));
  }

  const defaultResult: DbSubscriptionRecord = {
    plan: 'free',
    status: 'active',
    expiresAt: null,
    isActive: false,
    userTokenHash: candidateHashes[0] || null,
  };

  if ((candidateHashes.length === 0 && !params.userId) || !isSupabaseConfigured()) {
    return defaultResult;
  }

  const nowMs = Date.now();
  let bestActive: DbSubscriptionRecord | null = null;
  let latestRecord: DbSubscriptionRecord | null = null;

  const inspectSubRow = (row: any) => {
    const planSlug = String(row.plan || 'free').toLowerCase() as 'free' | 'pro' | 'enterprise';
    const rawStatus = String(row.status || 'active').toLowerCase() as
      | 'active'
      | 'expired'
      | 'cancelled';
    const expiresAt = row.expires_at ? String(row.expires_at) : null;
    const notExpired = !expiresAt || new Date(expiresAt).getTime() > nowMs;
    const isActivePaid = planSlug !== 'free' && rawStatus === 'active' && notExpired;

    const mapped: DbSubscriptionRecord = {
      plan: isActivePaid ? planSlug : 'free',
      status: !notExpired && planSlug !== 'free' ? 'expired' : rawStatus,
      expiresAt,
      isActive: isActivePaid,
      userTokenHash: row.user_token_hash || (params.userId ? hashUserIdForBilling(params.userId) : null),
    };

    if (!latestRecord) {
      latestRecord = mapped;
    }

    if (isActivePaid) {
      if (!bestActive || getTierRank(mapped.plan) > getTierRank(bestActive.plan)) {
        bestActive = mapped;
      }
    }
  };

  try {
    if (params.userId) {
      const { data: subsByUser } = await supabaseAdmin
        .from('subscriptions')
        .select('user_token_hash, plan, status, expires_at, updated_at')
        .eq('user_id', params.userId);
      if (subsByUser && subsByUser.length > 0) {
        subsByUser.forEach(inspectSubRow);
      }
    }

    if (candidateHashes.length > 0) {
      const { data: subsByHash } = await supabaseAdmin
        .from('subscriptions')
        .select('user_token_hash, plan, status, expires_at, updated_at')
        .in('user_token_hash', candidateHashes);
      if (subsByHash && subsByHash.length > 0) {
        subsByHash.forEach(inspectSubRow);
      }
    }
  } catch {
    // Table might not exist before migration; gracefully fall through to profiles check
  }

  if (bestActive) {
    return bestActive;
  }

  // If an authoritative row exists in `public.subscriptions` (e.g. explicitly cancelled or expired),
  // NEVER fall through to stale `public.profiles` / legacy `public.users` rows that could resurrect a cancelled plan!
  if (latestRecord) {
    return latestRecord;
  }

  // Authoritative `public.profiles` check ONLY when no row exists in `public.subscriptions` yet
  if (params.userId) {
    try {
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('plan, plan_expires_at')
        .eq('id', params.userId)
        .maybeSingle();

      if (profile) {
        const slug = String(profile.plan || 'free').toLowerCase() as 'free' | 'pro' | 'enterprise';
        const expiresAt = profile.plan_expires_at ? String(profile.plan_expires_at) : null;
        const notExpired = !expiresAt || new Date(expiresAt).getTime() > nowMs;
        if (slug !== 'free' && notExpired) {
          return {
            plan: slug,
            status: 'active',
            expiresAt,
            isActive: true,
            userTokenHash: hashUserIdForBilling(params.userId),
          };
        }
      }
    } catch {}

    // Legacy compatibility fallback against `public.users`
    try {
      const { data: dbUser } = await supabaseAdmin
        .from('users')
        .select('plan, subscription_status, plan_expires_at')
        .eq('id', params.userId)
        .maybeSingle();

      if (dbUser) {
        const slug = String(dbUser.plan || 'FREE').toLowerCase() as 'free' | 'pro' | 'enterprise';
        const status = String(dbUser.subscription_status || 'ACTIVE').toLowerCase() as
          | 'active'
          | 'expired'
          | 'cancelled';
        const expiresAt = dbUser.plan_expires_at ? String(dbUser.plan_expires_at) : null;
        const notExpired = !expiresAt || new Date(expiresAt).getTime() > nowMs;
        const isActivePaid = slug !== 'free' && status === 'active' && notExpired;

        if (isActivePaid) {
          return {
            plan: slug,
            status: 'active',
            expiresAt,
            isActive: true,
            userTokenHash: hashUserIdForBilling(params.userId),
          };
        }
      }
    } catch {}
  }

  return latestRecord || defaultResult;
}

/**
 * Fetch the latest invoice for a user's token hashes (optionally filtered by orderId).
 */
export async function getLatestInvoiceFromDb(params: {
  userId?: string | null;
  billingToken?: string | null;
  orderId?: string | null;
}): Promise<DbInvoiceSummary | null> {
  if (!isSupabaseConfigured()) return null;

  const candidateHashes: string[] = [];
  if (params.userId) {
    candidateHashes.push(hashUserIdForBilling(params.userId));
  }
  if (isValidBillingToken(params.billingToken)) {
    candidateHashes.push(hashBillingCookieToken(params.billingToken));
  }
  if (candidateHashes.length === 0) return null;

  try {
    let query = supabaseAdmin
      .from('payment_invoices')
      .select('id, order_id, provider_payment_id, plan, amount_usd, status, created_at, updated_at')
      .in('user_token_hash', candidateHashes)
      .order('created_at', { ascending: false })
      .limit(1);

    if (params.orderId) {
      query = query.eq('order_id', params.orderId);
    }

    const { data } = await query;
    const row = data?.[0];
    if (!row) return null;

    return {
      id: row.id,
      orderId: row.order_id || null,
      providerPaymentId: row.provider_payment_id || null,
      plan: row.plan as BillingPlanSlug,
      amountUsd: Number(row.amount_usd),
      status: row.status as InvoiceStatus,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
}

// ==============================================================================
// Distributed Rate Limiter for Billing Checkout (5 req / 1 min + 20 / hour)
// ==============================================================================

export async function checkBillingCheckoutRateLimit(identifier: string): Promise<boolean> {
  const minAllowed = await checkDistributedRateLimit('billing:checkout:min', identifier, 5, 60);
  if (!minAllowed) return false;
  return checkDistributedRateLimit('billing:checkout:hour', identifier, 20, 3600);
}

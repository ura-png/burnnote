import crypto from 'crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { PLAN_LIMITS, PlanType } from '@/lib/auth-and-subscription';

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

/**
 * Recursively sort object keys alphabetically as required by NOWPayments IPN HMAC-SHA512 spec.
 */
export function sortObjectKeysRecursively(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysRecursively);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = sortObjectKeysRecursively(record[key]);
        return acc;
      }, {});
  }
  return value;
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

  // Authoritative `public.profiles` check for authenticated Supabase Auth users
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
// Upstash Rate Limiter for Billing Checkout (10 req / 1 min)
// ==============================================================================

let billingCheckoutRatelimit: Ratelimit | null = null;
const billingFallbackMap = new Map<string, { count: number; resetAt: number }>();

function initBillingRatelimit(): Ratelimit | null {
  if (billingCheckoutRatelimit) return billingCheckoutRatelimit;
  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || url.includes('your-redis') || url.includes('placeholder')) {
    return null;
  }
  try {
    const redis = new Redis({ url, token, retry: false });
    billingCheckoutRatelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, '1 m'),
      prefix: 'burnnote:rl:billing:checkout',
      analytics: false,
      timeout: 800,
    });
    return billingCheckoutRatelimit;
  } catch {
    return null;
  }
}

export async function checkBillingCheckoutRateLimit(identifier: string): Promise<boolean> {
  const limiter = initBillingRatelimit();
  if (limiter) {
    try {
      const { success } = await limiter.limit(identifier);
      return success;
    } catch {
      // Fall through to in-memory limiter
    }
  }

  const now = Date.now();
  const existing = billingFallbackMap.get(identifier);
  if (!existing || now > existing.resetAt) {
    billingFallbackMap.set(identifier, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= 10) {
    return false;
  }
  existing.count += 1;
  return true;
}

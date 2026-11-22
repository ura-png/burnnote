export type PlanType = 'FREE' | 'PRO' | 'ENTERPRISE';
export type BillingCycle = 'MONTHLY' | 'YEARLY';

export interface PlanLimits {
  name: PlanType;
  maxChars: number;
  maxFileSizeBytes: number;
  maxTtlHours: number;
  allowedViews: number[];
  allowPassword: boolean;
  priorityQueue: boolean;
  priceMonthlyUah: number;
  priceMonthlyUsd: number;
  priceYearlyUah: number;
  priceYearlyUsd: number;
}

export const PLAN_LIMITS: Record<PlanType, PlanLimits> = {
  FREE: {
    name: 'FREE',
    maxChars: 2000,
    maxFileSizeBytes: 0, // File attachments forbidden on FREE plan (Spec)
    maxTtlHours: 24,
    allowedViews: [1],
    allowPassword: false, // Additional password protection is a PRO/ENTERPRISE feature
    priorityQueue: false,
    priceMonthlyUah: 0,
    priceMonthlyUsd: 0,
    priceYearlyUah: 0,
    priceYearlyUsd: 0,
  },
  PRO: {
    name: 'PRO',
    maxChars: 100000,
    maxFileSizeBytes: 50 * 1024 * 1024, // 50MB
    maxTtlHours: 24, // Max 24h (supports flexible short timers: 5m, 15m, 1h, 6h, 12h, 24h)
    allowedViews: [1, 2, 3, 4, 5], // 1–5 views (Spec)
    allowPassword: true, // Additional password protection with client PBKDF2-SHA256 600k + per-note salt
    priorityQueue: true,
    priceMonthlyUah: 199,
    priceMonthlyUsd: 4.99,
    priceYearlyUah: 1990,
    priceYearlyUsd: 49.99,
  },
  ENTERPRISE: {
    name: 'ENTERPRISE',
    maxChars: 500000, // Up to 500,000 chars (Spec)
    maxFileSizeBytes: 250 * 1024 * 1024, // 250MB (Spec)
    maxTtlHours: 72, // Up to 72h (Spec)
    allowedViews: [1, 2, 3, 4, 5, 10, 20], // 1–20 views (strict superset of PRO)
    allowPassword: true,
    priorityQueue: true,
    priceMonthlyUah: 999,
    priceMonthlyUsd: 24.99,
    priceYearlyUah: 9990,
    priceYearlyUsd: 249.99,
  },
};

export interface UserSession {
  id: string;
  email: string;
  emailConfirmed?: boolean;
  authProvider?: 'email' | 'google' | 'apple' | string;
  plan: PlanType;
  subscriptionStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  planExpiresAt: string | null;
  billingCycle: BillingCycle;
  credits: number;
}

export function isPlanActive(session: UserSession | null | undefined): boolean {
  if (!session) return false;
  if (session.emailConfirmed === false) return false;
  if (session.plan === 'FREE') return false;
  if (session.subscriptionStatus !== 'ACTIVE') return false;
  if (!session.planExpiresAt) return true;
  return new Date(session.planExpiresAt).getTime() > Date.now();
}

/** Returns numeric plan level: 0=FREE, 1=PRO, 2=ENTERPRISE */
export function getPlanLevel(session: UserSession | null | undefined): 0 | 1 | 2 {
  if (!session || !isPlanActive(session)) return 0;
  if (session.plan === 'ENTERPRISE') return 2;
  if (session.plan === 'PRO') return 1;
  return 0;
}

/** Returns the effective PLAN_LIMITS for the given session */
export function getEffectiveLimits(session: UserSession | null | undefined): PlanLimits {
  if (!session || !isPlanActive(session)) return PLAN_LIMITS.FREE;
  return PLAN_LIMITS[session.plan] ?? PLAN_LIMITS.FREE;
}

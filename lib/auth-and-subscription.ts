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
    maxFileSizeBytes: 2 * 1024 * 1024, // 2MB
    maxTtlHours: 24,
    allowedViews: [1],
    allowPassword: false, // Additional password protection is a PRO feature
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
    allowedViews: [1], // Strictly 1 view (Burn on read)
    allowPassword: true, // Additional password protection with client PBKDF2 hash
    priorityQueue: true,
    priceMonthlyUah: 199,
    priceMonthlyUsd: 4.99,
    priceYearlyUah: 1990,
    priceYearlyUsd: 49.99,
  },
  ENTERPRISE: {
    name: 'ENTERPRISE',
    maxChars: 1000000,
    maxFileSizeBytes: 200 * 1024 * 1024, // 200MB
    maxTtlHours: 24,
    allowedViews: [1],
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
  plan: PlanType;
  subscriptionStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  planExpiresAt: string | null;
  billingCycle: BillingCycle;
  credits: number;
}

export function isPlanActive(session: UserSession | null | undefined): boolean {
  if (!session) return false;
  if (session.plan === 'FREE') return false;
  if (session.subscriptionStatus !== 'ACTIVE') return false;
  if (!session.planExpiresAt) return true;
  return new Date(session.planExpiresAt).getTime() > Date.now();
}

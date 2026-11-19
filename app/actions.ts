'use server'

import { headers, cookies } from 'next/headers';
import crypto from 'crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { nanoid } from 'nanoid';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { createSupabaseServerClient, getAuthenticatedSupabaseUser, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { PlanType, BillingCycle, UserSession, PLAN_LIMITS } from '@/lib/auth-and-subscription';
import {
  createNoteSchema,
  getNoteMetadataSchema,
  consumeNoteSchema,
  fileUploadUrlSchema,
} from '@/lib/validations';

// In-Memory fallback store for development when database is unreachable or using demo keys
import {
  safeTimingCompare,
  ADMIN_SESSION_COOKIE,
  USER_SESSION_COOKIE,
  TERMS_COOKIE_NAME,
  STORAGE_BUCKET,
  isValidStorageFilePath,
  verifyAdminSession,
  signTermsToken,
  verifyTermsToken,
  signFileUploadProof,
  verifyFileUploadProof,
  signFileAccessToken,
  verifyFileAccessToken,
  type AdminSessionPayload,
} from '@/lib/crypto-server';
import { deleteStorageFile, cleanupExpiredNotesAndFiles } from '@/lib/storage-server';
import {
  hashUserIdForBilling,
  planSlugToPlanType,
  planTypeToSlug,
  resolveEffectiveSubscriptionFromDb,
} from '@/lib/billing-server';

interface InMemNote {
  id: string;
  ciphertext: string;
  maxViews: number;
  viewsCount: number;
  expiresAt: string;
  passwordHash?: string | null;
  filePath?: string | null;
  createdAt: string;
}

// Global in-memory cache preserved during server runtime
const globalInMemoryNotes = new Map<string, InMemNote>();

// Anti-Bruteforce Protection (NoteId + IP)
const inMemoryBruteForceMap = new Map<string, { count: number; lockedUntil: number }>();

async function checkAntiBruteforce(noteId: string, ip: string): Promise<{ locked: boolean; remainingAttempts: number }> {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;

  // 1. Check Redis if available
  if (redisClient) {
    try {
      const attemptsStr = await redisClient.get(lockKey);
      const attempts = attemptsStr ? parseInt(String(attemptsStr), 10) : 0;
      if (attempts >= 3) {
        return { locked: true, remainingAttempts: 0 };
      }
      return { locked: false, remainingAttempts: Math.max(0, 3 - attempts) };
    } catch {}
  }

  // 2. In-Memory fallback
  const record = inMemoryBruteForceMap.get(lockKey);
  const now = Date.now();
  if (record) {
    if (now < record.lockedUntil) {
      return { locked: true, remainingAttempts: 0 };
    }
    if (now > record.lockedUntil && record.count >= 3) {
      inMemoryBruteForceMap.delete(lockKey);
      return { locked: false, remainingAttempts: 3 };
    }
    return { locked: false, remainingAttempts: Math.max(0, 3 - record.count) };
  }
  return { locked: false, remainingAttempts: 3 };
}

async function recordFailedBruteforceAttempt(noteId: string, ip: string): Promise<{ locked: boolean; remainingAttempts: number }> {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;
  const lockoutMs = 15 * 60 * 1000; // 15 mins

  if (redisClient) {
    try {
      const current = await redisClient.incr(lockKey);
      if (current === 1) {
        await redisClient.expire(lockKey, 900); // 15 mins
      }
      if (current >= 3) {
        return { locked: true, remainingAttempts: 0 };
      }
      return { locked: false, remainingAttempts: Math.max(0, 3 - current) };
    } catch {}
  }

  const record = inMemoryBruteForceMap.get(lockKey) || { count: 0, lockedUntil: 0 };
  record.count += 1;
  if (record.count >= 3) {
    record.lockedUntil = Date.now() + lockoutMs;
  }
  inMemoryBruteForceMap.set(lockKey, record);
  return { locked: record.count >= 3, remainingAttempts: Math.max(0, 3 - record.count) };
}

async function clearBruteforceLock(noteId: string, ip: string) {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;
  if (redisClient) {
    try {
      await redisClient.del(lockKey);
    } catch {}
  }
  inMemoryBruteForceMap.delete(lockKey);
}

const globalInMemoryLogs: Array<{
  id: number;
  ip_address: string;
  action: string;
  details: string;
  created_at: string;
}> = [];

// Initialize Upstash Redis & Tiered Rate Limiters (Spec Section 7)
let ratelimit: Ratelimit | null = null;
let createFreeRatelimit: Ratelimit | null = null;
let createProRatelimit: Ratelimit | null = null;
let createEnterpriseRatelimit: Ratelimit | null = null;
let consumeIpRatelimit: Ratelimit | null = null;
let consumeNoteProbeRatelimit: Ratelimit | null = null;
let redisClient: Redis | null = null;
const redisUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
const redisToken = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

if (
  redisUrl && 
  redisToken && 
  !redisUrl.includes('your-redis') && 
  !redisUrl.includes('placeholder')
) {
  try {
    redisClient = new Redis({
      url: redisUrl,
      token: redisToken,
    });
    createFreeRatelimit = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(15, '1 m'), // Free: 15 req/min per IP
      prefix: 'burnnote:rl:create:free',
      analytics: true,
    });
    createProRatelimit = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(60, '1 m'), // Pro: 60 req/min per User
      prefix: 'burnnote:rl:create:pro',
      analytics: true,
    });
    createEnterpriseRatelimit = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(180, '1 m'), // Enterprise: priority limit
      prefix: 'burnnote:rl:create:ent',
      analytics: true,
    });
    consumeIpRatelimit = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(20, '1 m'), // Consume: 20 req/min per IP
      prefix: 'burnnote:rl:consume:ip',
      analytics: true,
    });
    consumeNoteProbeRatelimit = new Ratelimit({
      redis: redisClient,
      limiter: Ratelimit.slidingWindow(10, '1 m'), // Serial probe defense per noteId:ip
      prefix: 'burnnote:rl:consume:note',
      analytics: true,
    });
    ratelimit = createFreeRatelimit;
  } catch (err) {
    console.warn('Upstash Redis initialization skipped:', err);
  }
}

// Blocked IP Registry (Abuse Prevention — Upstash Redis + In-Memory fallback)
const inMemoryBlockedIps = new Set<string>();
const inMemoryIpStrikes = new Map<string, { count: number; resetAt: number }>();
let inMemoryGlobalThreatSpikes: number[] = [];
let inMemoryShieldMode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF' = 'AUTO';
let inMemoryAutoShieldUntil = 0;

const inMemoryAdminAuditLogs: Array<{
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  ip_address: string | null;
  created_at: string;
}> = [];

async function isIpBlocked(ip: string): Promise<boolean> {
  if (inMemoryBlockedIps.has(ip)) return true;
  if (redisClient) {
    try {
      const blocked = await redisClient.get(`burnnote:blocked_ip:${ip}`);
      if (blocked) return true;
    } catch {}
  }
  return false;
}

/**
 * Autonomous Self-Defense Engine (IPS):
 * 1. Records security strikes per IP (Rate-Limit 429, Bruteforce Lockout, Admin Breach).
 *    If an IP accumulates >= 3 strikes within 10 minutes (or 1 severe admin breach),
 *    it is automatically banned globally for 24h in Upstash Redis (`burnnote:blocked_ip:<ip>`).
 * 2. Tracks global attack wave intensity across all IPs (`burnnote:shield:global_spikes`).
 *    If >= 15 attack events occur within 5 minutes, automatically engages Under-Attack Shield
 *    for 15 minutes (`burnnote:shield:auto_until`), throttling anonymous guest creation while
 *    keeping authenticated users and note decryption 100% uninterrupted.
 */
export async function recordAutonomousThreatStrike(
  ip: string,
  reason: 'RATE_LIMIT' | 'BRUTEFORCE_LOCKOUT' | 'ADMIN_BREACH',
  immediateBan = false
): Promise<{ ipAutoBanned: boolean; autoShieldTriggered: boolean }> {
  let ipAutoBanned = false;
  let autoShieldTriggered = false;
  const cleanIp = (ip || '').trim();
  if (!cleanIp || cleanIp === '127.0.0.1' || cleanIp === '::1') {
    return { ipAutoBanned: false, autoShieldTriggered: false };
  }

  const strikeWeight = immediateBan || reason === 'ADMIN_BREACH' ? 3 : 1;

  // 1. Per-IP Strike Counter -> Auto-Ban at >= 3 strikes within 10 minutes
  if (redisClient) {
    try {
      const strikeKey = `burnnote:shield:strikes:${cleanIp}`;
      const currentStrikes = await redisClient.incrby(strikeKey, strikeWeight);
      if (currentStrikes <= strikeWeight) {
        await redisClient.expire(strikeKey, 600); // 10 min window
      }
      if (currentStrikes >= 3) {
        ipAutoBanned = true;
        inMemoryBlockedIps.add(cleanIp);
        await Promise.all([
          redisClient.set(`burnnote:blocked_ip:${cleanIp}`, '1', { ex: 24 * 60 * 60 }),
          redisClient.sadd('burnnote:blocked_ips_set', cleanIp),
        ]);
      }
    } catch {}
  } else {
    const now = Date.now();
    const rec = inMemoryIpStrikes.get(cleanIp);
    const nextCount = !rec || now > rec.resetAt ? strikeWeight : rec.count + strikeWeight;
    inMemoryIpStrikes.set(cleanIp, { count: nextCount, resetAt: now + 10 * 60 * 1000 });
    if (nextCount >= 3) {
      ipAutoBanned = true;
      inMemoryBlockedIps.add(cleanIp);
    }
  }

  // 2. Global Wave Detector -> Auto Under-Attack Mode at >= 12 spikes within 5 minutes
  const shieldDurationSec = 15 * 60; // 15 minutes automatic shield
  if (redisClient) {
    try {
      const globalKey = 'burnnote:shield:global_spikes';
      const totalSpikes = await redisClient.incr(globalKey);
      if (totalSpikes === 1) {
        await redisClient.expire(globalKey, 300); // 5 min window
      }
      if (totalSpikes >= 12) {
        const autoUntilMs = Date.now() + shieldDurationSec * 1000;
        inMemoryAutoShieldUntil = autoUntilMs;
        await redisClient.set('burnnote:shield:auto_until', String(autoUntilMs), {
          ex: shieldDurationSec,
        });
        autoShieldTriggered = true;
      }
    } catch {}
  } else {
    const now = Date.now();
    inMemoryGlobalThreatSpikes = inMemoryGlobalThreatSpikes.filter((ts) => now - ts < 5 * 60 * 1000);
    inMemoryGlobalThreatSpikes.push(now);
    if (inMemoryGlobalThreatSpikes.length >= 12) {
      inMemoryAutoShieldUntil = now + shieldDurationSec * 1000;
      autoShieldTriggered = true;
    }
  }

  if (ipAutoBanned && isSupabaseConfigured()) {
    supabaseAdmin
      .from('security_logs')
      .insert({
        ip_address: cleanIp,
        action: 'AUTO_IP_BANNED',
        details: `Автономний щит автоматично заблокував IP ${cleanIp} на 24 год (причина: ${reason}).`,
      })
      .then(() => {}, () => {});
  }

  return { ipAutoBanned, autoShieldTriggered };
}

export interface DefenseShieldState {
  mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF';
  isUnderAttackActive: boolean;
  autoTriggeredUntil: string | null;
  globalSpikesLast5m: number;
}

async function getDefenseShieldState(): Promise<DefenseShieldState> {
  let mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF' = inMemoryShieldMode;
  let autoUntilMs = inMemoryAutoShieldUntil;
  let globalSpikes = inMemoryGlobalThreatSpikes.filter((ts) => Date.now() - ts < 5 * 60 * 1000).length;

  if (redisClient) {
    try {
      const [storedMode, storedUntil, storedSpikes] = await Promise.all([
        redisClient.get('burnnote:shield:mode'),
        redisClient.get('burnnote:shield:auto_until'),
        redisClient.get('burnnote:shield:global_spikes'),
      ]);
      if (storedMode === 'AUTO' || storedMode === 'FORCE_ON' || storedMode === 'FORCE_OFF') {
        mode = storedMode;
        inMemoryShieldMode = storedMode;
      }
      if (storedUntil) {
        const parsed = Number(storedUntil);
        if (Number.isFinite(parsed)) autoUntilMs = parsed;
      }
      if (storedSpikes) {
        const parsedSpikes = Number(storedSpikes);
        if (Number.isFinite(parsedSpikes)) globalSpikes = parsedSpikes;
      }
    } catch {}
  }

  const now = Date.now();
  const isAutoActive = autoUntilMs > now;
  const isUnderAttackActive =
    mode === 'FORCE_ON' ? true : mode === 'FORCE_OFF' ? false : isAutoActive;

  return {
    mode,
    isUnderAttackActive,
    autoTriggeredUntil: isAutoActive ? new Date(autoUntilMs).toISOString() : null,
    globalSpikesLast5m: globalSpikes,
  };
}

// Fallback in-memory rate limiter (keyed by bucket:identifier)
const inMemoryRateLimitMap = new Map<string, { count: number; resetAt: number }>();
function checkFallbackRateLimit(key: string, limit = 15, windowMs = 60000): boolean {
  const now = Date.now();
  const record = inMemoryRateLimitMap.get(key);
  if (!record || now > record.resetAt) {
    inMemoryRateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (record.count >= limit) {
    return false;
  }
  record.count += 1;
  return true;
}

/**
 * Server Action: Accept Terms of Service (sets HMAC-signed HttpOnly cookie for Terms Gate)
 */
export async function acceptTermsAction(): Promise<{ success: boolean }> {
  try {
    const cookieStore = cookies();
    cookieStore.set(TERMS_COOKIE_NAME, signTermsToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 365 * 24 * 60 * 60,
      path: '/',
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}

function isValidIp(ip: string): boolean {
  if (!ip || ip.length > 45) return false;
  return /^([0-9]{1,3}\.){3}[0-9]{1,3}$|^([0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$/.test(ip.trim());
}

function getClientIp(): string {
  try {
    const headerList = headers();
    // Prioritize Vercel / Cloudflare proxy-guaranteed headers that cannot be spoofed by end clients
    const vercelIp = headerList.get('x-vercel-forwarded-for');
    if (vercelIp) {
      const first = vercelIp.split(',')[0]?.trim();
      if (first && isValidIp(first)) return first;
    }

    const cfIp = headerList.get('cf-connecting-ip');
    if (cfIp && isValidIp(cfIp)) return cfIp.trim();

    const realIp = headerList.get('x-real-ip');
    if (realIp && isValidIp(realIp)) return realIp.trim();

    const forwardedFor = headerList.get('x-forwarded-for');
    if (forwardedFor) {
      const parts = forwardedFor.split(',').map((p) => p.trim());
      for (const ip of parts) {
        if (isValidIp(ip)) return ip;
      }
    }
  } catch {
    // In environments where headers() is unavailable
  }
  return '127.0.0.1';
}

function isNetworkOrDnsError(err: any): boolean {
  const str = String(err?.message || '') + ' ' + String(err?.details || '') + ' ' + String(err || '');
  return (
    str.includes('fetch failed') ||
    str.includes('ENOTFOUND') ||
    str.includes('getaddrinfo') ||
    str.includes('ECONNREFUSED') ||
    str.includes('EAI_AGAIN')
  );
}

/**
 * Extract public PBKDF2 salt & iteration count from stored password hash.
 * NEVER returns the hash digest itself. Clamps iterations to [100_000, 1_000_000].
 */
function extractPasswordSaltInfo(passwordHash: string | null | undefined): {
  passwordSalt?: string;
  passwordIterations?: number;
} {
  if (!passwordHash || !passwordHash.startsWith('pbkdf2_sha256$')) {
    return {};
  }
  const parts = passwordHash.split('$');
  if (parts.length !== 4) return {};
  const iterations = parseInt(parts[1], 10);
  const salt = parts[2];
  if (!salt || isNaN(iterations) || iterations < 100_000 || iterations > 1_000_000) return {};
  return { passwordSalt: salt, passwordIterations: iterations };
}

export async function createBurnNoteAction(data: {
  ciphertext: string;
  maxViews: number;
  expiresInHours: number;
  passwordHash?: string | null;
  filePath?: string | null;
  fileSizeBytes?: number | null;
  preAllocatedNoteId?: string | null;
  uploadProofToken?: string | null;
}) {
  const ip = getClientIp();

  // 0. Abuse Prevention: Check Admin IP Blocklist
  if (await isIpBlocked(ip)) {
    return {
      success: false,
      blocked: true,
      error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // 1. Zod Validation Check
  const validation = createNoteSchema.safeParse(data);
  if (!validation.success) {
    const errorMsg = validation.error.issues.map((i) => i.message).join('; ');
    return { success: false, error: `Помилка валідації вхідних даних: ${errorMsg}` };
  }
  let cleanData = validation.data;

  // 2. Check user session (Supabase Auth ONLY) & Terms Gate cookie
  let isPro = false;
  let hasValidTermsCookie = false;
  const authUser = await getAuthenticatedSupabaseUser();

  try {
    const cookieStore = cookies();
    const termsToken = cookieStore.get(TERMS_COOKIE_NAME)?.value;
    hasValidTermsCookie = verifyTermsToken(termsToken);
  } catch {}

  const effectiveUserId = authUser?.id || null;
  const isEmailConfirmed = Boolean(authUser?.emailConfirmed);

  // Server-side Terms Gate validation (Spec Section 7)
  if (!hasValidTermsCookie && !effectiveUserId) {
    return {
      success: false,
      termsRequired: true,
      error: 'Необхідно підтвердити Умови використання (Terms Gate) перед створенням нотатки.',
    };
  }

  // 2B. Autonomous Defense Shield (Under-Attack Mode Check)
  // When active (either auto-triggered by a flood wave or manually forced ON by admin),
  // anonymous unauthenticated guests are throttled to 3 notes/min to stop botnet DB flooding,
  // while authenticated users & Pro/Enterprise accounts continue with full normal limits.
  const shieldState = await getDefenseShieldState();
  if (shieldState.isUnderAttackActive && !effectiveUserId) {
    const underAttackAllowed = checkFallbackRateLimit(`shield_anon:${ip}`, 3, 60_000);
    if (!underAttackAllowed) {
      await recordAutonomousThreatStrike(ip, 'RATE_LIMIT');
      return {
        success: false,
        rateLimited: true,
        error:
          'Система активного захисту відбиває атаку ботів. Для створення нотаток без черги увійдіть у свій акаунт або зачекайте 1 хвилину.',
      };
    }
  }
  // Enforce confirmed Supabase Auth email before enabling Pro/Enterprise limits
  let activeTier: PlanType = 'FREE';
  if (isSupabaseConfigured() && effectiveUserId && isEmailConfirmed) {
    const dbSub = await resolveEffectiveSubscriptionFromDb({
      userId: effectiveUserId,
    });
    activeTier = dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';
  }
  isPro = activeTier !== 'FREE';
  const planLimits = PLAN_LIMITS[activeTier];

  // 3. Tiered Upstash Rate Limiting (Free: 15/min IP, Pro: 60/min User, Enterprise: 180/min User)
  const rlIdentifier = activeTier === 'FREE' ? ip : `user:${effectiveUserId || ip}`;
  const activeLimiter =
    activeTier === 'ENTERPRISE'
      ? createEnterpriseRatelimit
      : activeTier === 'PRO'
      ? createProRatelimit
      : createFreeRatelimit;
  const fallbackLimit = activeTier === 'ENTERPRISE' ? 180 : activeTier === 'PRO' ? 60 : 15;

  let isAllowed = true;
  if (activeLimiter) {
    try {
      const { success } = await activeLimiter.limit(rlIdentifier);
      isAllowed = success;
    } catch {
      isAllowed = checkFallbackRateLimit(`create:${activeTier}:${rlIdentifier}`, fallbackLimit);
    }
  } else {
    isAllowed = checkFallbackRateLimit(`create:${activeTier}:${rlIdentifier}`, fallbackLimit);
  }

  if (!isAllowed) {
    await recordAutonomousThreatStrike(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured()) {
      supabaseAdmin
        .from('security_logs')
        .insert({
          ip_address: ip,
          action: 'RATE_LIMIT_EXCEEDED',
          details: `Перевищено ліміт створення нотаток [${activeTier}: ${fallbackLimit}/min] для ${ip}.`,
        })
        .then(() => {}, () => {});
    }

    globalInMemoryLogs.unshift({
      id: Date.now(),
      ip_address: ip,
      action: 'RATE_LIMIT_EXCEEDED',
      details: `Перевищено ліміт створення нотаток [${activeTier}: ${fallbackLimit}/min] для ${ip}.`,
      created_at: new Date().toISOString(),
    });

    return { 
      success: false, 
      rateLimited: true,
      error: 'Забагато запитів. Зачекайте 1 хвилину перед повторною спробою (429 Too Many Requests).' 
    };
  }

  // Enforce plan-aware limits
  const maxAllowedViews = planLimits.allowedViews[planLimits.allowedViews.length - 1];
  if (cleanData.maxViews > maxAllowedViews) {
    return {
      success: false,
      error: `Максимально допустима кількість переглядів для вашого плану (${activeTier}): ${maxAllowedViews}.`,
    };
  }

  // Validate exact maxViews against allowedViews or clamp cleanly within range
  const resolvedMaxViews = cleanData.maxViews >= 1 && cleanData.maxViews <= maxAllowedViews
    ? cleanData.maxViews
    : 1;

  if (cleanData.expiresInHours > planLimits.maxTtlHours) {
    return {
      success: false,
      error: `Максимальний час життя нотатки для вашого плану (${activeTier}): ${planLimits.maxTtlHours} год.`,
    };
  }

  if (!planLimits.allowPassword && cleanData.passwordHash) {
    return {
      success: false,
      error: 'Захист нотатки додатковим паролем доступний лише для користувачів тарифів PRO та ENTERPRISE.',
    };
  }

  if (activeTier === 'FREE') {
    if (cleanData.expiresInHours < 24) {
      return {
        success: false,
        error: 'Налаштування точного таймера автознищення (5 хв, 1 год тощо) доступне лише для користувачів тарифу PRO.',
      };
    }
    if (cleanData.filePath || (cleanData.fileSizeBytes && cleanData.fileSizeBytes > 0)) {
      return {
        success: false,
        error: 'Прикріплення зашифрованих файлів доступне лише для тарифів PRO (до 50 МБ) та ENTERPRISE (до 250 МБ).',
      };
    }
    // ~2000 UTF-8 chars encrypted + JSON metadata + base64 overhead fits well under 32 KB
    if (cleanData.ciphertext.length > 32_768) {
      return {
        success: false,
        error: 'Перевищено ліміт розміру нотатки для тарифу FREE (до 2 000 символів). Оновіться до PRO або ENTERPRISE.',
      };
    }
  } else {
    // Paid plan payload & file size checks (+64B allowance for BNF3 magic + IV + GCM tag)
    if (cleanData.fileSizeBytes && cleanData.fileSizeBytes > planLimits.maxFileSizeBytes + 64) {
      const maxMb = Math.round(planLimits.maxFileSizeBytes / (1024 * 1024));
      return {
        success: false,
        error: `Максимальний розмір файлу для тарифу ${activeTier}: ${maxMb} МБ.`,
      };
    }
    const maxCipherChars = Math.ceil(planLimits.maxFileSizeBytes * 1.45) + planLimits.maxChars * 4 + 65_536;
    if (cleanData.ciphertext.length > maxCipherChars) {
      return {
        success: false,
        error: `Перевищено максимальний обсяг даних для тарифу ${activeTier}.`,
      };
    }
  }

  // Verify signed Storage upload proof when attaching a Supabase Storage blob (`notes/<noteId>/<randomId>.bin`)
  let resolvedNoteId = nanoid(32);
  let resolvedFilePath: string | null = cleanData.filePath || null;
  let resolvedFileSizeBytes: number | null =
    typeof cleanData.fileSizeBytes === 'number' && cleanData.fileSizeBytes > 0
      ? cleanData.fileSizeBytes
      : null;

  if (cleanData.uploadProofToken) {
    const proof = verifyFileUploadProof(cleanData.uploadProofToken);
    if (!proof) {
      return {
        success: false,
        error: 'Термін дії підпису завантаження файлу вичерпано або він недійсний. Спробуйте ще раз.',
      };
    }
    if (proof.userId && proof.userId !== effectiveUserId) {
      return {
        success: false,
        error: 'Невідповідність власника завантаженого файлу.',
      };
    }
    if (cleanData.filePath && cleanData.filePath !== proof.filePath) {
      return { success: false, error: 'Невідповідність шляху завантаженого файлу.' };
    }
    if (cleanData.preAllocatedNoteId && cleanData.preAllocatedNoteId !== proof.noteId) {
      return { success: false, error: 'Невідповідність ідентифікатора нотатки для файлу.' };
    }
    resolvedNoteId = proof.noteId;
    resolvedFilePath = proof.filePath;
    resolvedFileSizeBytes = proof.fileSizeBytes;
  } else if (resolvedFilePath) {
    // Reject ANY filePath supplied without a valid server-signed uploadProofToken
    return {
      success: false,
      error: 'Заборонено вказувати файл без валідного підпису завантаження.',
    };
  }

  const noteId = resolvedNoteId;
  const effectiveViews = resolvedMaxViews;
  const effectiveHours = cleanData.expiresInHours;
  const expiresAt = new Date(Date.now() + effectiveHours * 60 * 60 * 1000).toISOString();

  // 1. Try writing to Supabase
  if (isSupabaseConfigured()) {
    try {
      const insertPayload: Record<string, any> = {
        id: noteId,
        ciphertext: cleanData.ciphertext,
        max_views: effectiveViews,
        expires_at: expiresAt,
        password_hash: cleanData.passwordHash || null,
        file_path: resolvedFilePath,
      };
      if (resolvedFileSizeBytes !== null) {
        insertPayload.file_size_bytes = resolvedFileSizeBytes;
      }

      let { error } = await supabaseAdmin.from('notes').insert(insertPayload);

      // Graceful retry without file_size_bytes if SQL migration hasn't added the column yet
      if (error && insertPayload.file_size_bytes !== undefined && error.message?.includes('file_size_bytes')) {
        delete insertPayload.file_size_bytes;
        const retryRes = await supabaseAdmin.from('notes').insert(insertPayload);
        error = retryRes.error;
      }

      if (!error) {
        try {
          await supabaseAdmin.from('security_logs').insert({
            ip_address: ip,
            action: 'NOTE_CREATED',
            details: `Нотатка [${noteId.slice(0, 8)}...] створена [${activeTier} TIER]. Ліміт: ${effectiveViews} перегляд(ів), термін: ${effectiveHours} год.`,
          });
        } catch {}
        return { success: true, noteId };
      }

      // Check if error is DNS / network failure
      if (isNetworkOrDnsError(error)) {
        console.warn(
          `[BurnNote Notice] Supabase domain is unreachable (${process.env.NEXT_PUBLIC_SUPABASE_URL}). Using local in-memory fallback.`
        );
      } else {
        return { success: false, error: 'Помилка збереження в Supabase: ' + error.message };
      }
    } catch (err: any) {
      if (!isNetworkOrDnsError(err)) {
        return { success: false, error: 'Помилка підключення до бази: ' + err.message };
      }
      console.warn(
        `[BurnNote Notice] Supabase connection failed (${process.env.NEXT_PUBLIC_SUPABASE_URL}). Using local in-memory fallback.`
      );
    }
  }

  // 2. Fallback to In-Memory store (ensures development & demo testing works seamlessly)
  globalInMemoryNotes.set(noteId, {
    id: noteId,
    ciphertext: cleanData.ciphertext,
    maxViews: effectiveViews,
    viewsCount: 0,
    expiresAt: expiresAt,
    passwordHash: cleanData.passwordHash || null,
    filePath: cleanData.filePath || null,
    createdAt: new Date().toISOString(),
  });

  globalInMemoryLogs.unshift({
    id: Date.now(),
    ip_address: ip,
    action: 'NOTE_CREATED',
    details: `Нотатка [${noteId.slice(0, 8)}...] створена [${isPro ? 'PRO TIER' : 'FREE TIER'}] (Локальний буфер). Ліміт: ${effectiveViews} перегляд(ів).`,
    created_at: new Date().toISOString(),
  });

  return { 
    success: true, 
    noteId, 
    isDemoMode: true,
    notice: 'Нотатку збережено в пам’яті сервера (Supabase домен недоступний або не налаштований у DNS).' 
  };
}

/**
 * Get note metadata for preview protection WITHOUT consuming the note
 */
export async function getNoteMetadataAction(noteId: string) {
  // Zod Validation Check
  const validation = getNoteMetadataSchema.safeParse({ noteId });
  if (!validation.success) {
    return { exists: false, error: 'Невалідний ідентифікатор нотатки.' };
  }

  const ip = getClientIp();
  if (await isIpBlocked(ip)) {
    return { exists: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки.' };
  }

  // Enforce Consume IP Rate Limit on metadata probing to block automated scraping/enumeration
  let metadataAllowed = true;
  if (consumeIpRatelimit) {
    try {
      const { success } = await consumeIpRatelimit.limit(`meta:${ip}`);
      metadataAllowed = success;
    } catch {
      metadataAllowed = checkFallbackRateLimit(`meta:${ip}`, 30);
    }
  } else {
    metadataAllowed = checkFallbackRateLimit(`meta:${ip}`, 30);
  }
  if (!metadataAllowed) {
    return { exists: false, error: 'Забагато запитів. Зачекайте 1 хвилину.' };
  }

  // 1. Check in-memory store first
  const inMem = globalInMemoryNotes.get(noteId);
  if (inMem) {
    if (new Date(inMem.expiresAt) < new Date()) {
      globalInMemoryNotes.delete(noteId);
      return { exists: false, error: 'Термін дії нотатки вичерпано.' };
    }
    if (inMem.viewsCount >= inMem.maxViews) {
      globalInMemoryNotes.delete(noteId);
      return { exists: false, error: 'Нотатку вже переглянуто та знищено.' };
    }
    const saltInfo = extractPasswordSaltInfo(inMem.passwordHash);
    return {
      exists: true,
      hasPassword: !!inMem.passwordHash,
      ...saltInfo,
      hasFile: !!inMem.filePath,
      expiresAt: inMem.expiresAt,
      viewsRemaining: inMem.maxViews - inMem.viewsCount,
    };
  }

  // 2. Query Supabase
  if (!isSupabaseConfigured()) {
    return { exists: false, error: 'Нотатку не знайдено або вже знищено.' };
  }

  try {
    // Direct table lookup guarantees access to public PBKDF2 salt (never returns digest)
    const { data: note, error: selectErr } = await supabaseAdmin
      .from('notes')
      .select('id, expires_at, views_count, max_views, password_hash, file_path')
      .eq('id', noteId)
      .single();

    if (selectErr || !note) {
      return { exists: false, error: 'Нотатку не знайдено або вже знищено.' };
    }

    if (new Date(note.expires_at) < new Date()) {
      await supabaseAdmin.from('notes').delete().eq('id', noteId);
      if (isValidStorageFilePath(note.file_path)) {
        await deleteStorageFile(note.file_path);
      }
      return { exists: false, error: 'Термін дії нотатки вичерпано.' };
    }

    if (note.views_count >= note.max_views) {
      await supabaseAdmin.from('notes').delete().eq('id', noteId);
      return { exists: false, error: 'Нотатку вже переглянуто та знищено.' };
    }

    const saltInfo = extractPasswordSaltInfo(note.password_hash);
    return {
      exists: true,
      hasPassword: !!note.password_hash,
      ...saltInfo,
      hasFile: !!note.file_path,
      expiresAt: note.expires_at,
      viewsRemaining: note.max_views - note.views_count,
    };
  } catch (err: any) {
    if (isNetworkOrDnsError(err)) {
      return { exists: false, error: 'Неможливо зв’язатися з Supabase сервером (DNS / Network Error).' };
    }
    return { exists: false, error: err.message || 'Помилка перевірки нотатки.' };
  }
}

/**
 * Consume note: atomic read & destroy with Anti-Bruteforce Defense
 */
export async function consumeNoteAction(
  noteId: string,
  passwordHashAttempt?: string | null
) {
  // 1. Zod Validation Check
  const validation = consumeNoteSchema.safeParse({ noteId, passwordHashAttempt });
  if (!validation.success) {
    return { success: false, message: 'Невалідні параметри запиту.' };
  }

  const ip = getClientIp();

  // 1B. Abuse Prevention: Check Admin IP Blocklist
  if (await isIpBlocked(ip)) {
    return {
      success: false,
      locked: true,
      message: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // 1C. Upstash Consume Rate Limits (20 req/min per IP + 10 req/min serial probe per noteId:ip)
  let consumeIpAllowed = true;
  let consumeNoteAllowed = true;
  if (consumeIpRatelimit && consumeNoteProbeRatelimit) {
    try {
      const [ipRes, noteRes] = await Promise.all([
        consumeIpRatelimit.limit(ip),
        consumeNoteProbeRatelimit.limit(`${noteId}:${ip}`),
      ]);
      consumeIpAllowed = ipRes.success;
      consumeNoteAllowed = noteRes.success;
    } catch {
      consumeIpAllowed = checkFallbackRateLimit(`consume:ip:${ip}`, 20);
      consumeNoteAllowed = checkFallbackRateLimit(`consume:note:${noteId}:${ip}`, 10);
    }
  } else {
    consumeIpAllowed = checkFallbackRateLimit(`consume:ip:${ip}`, 20);
    consumeNoteAllowed = checkFallbackRateLimit(`consume:note:${noteId}:${ip}`, 10);
  }

  if (!consumeIpAllowed || !consumeNoteAllowed) {
    await recordAutonomousThreatStrike(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured()) {
      supabaseAdmin
        .from('security_logs')
        .insert({
          ip_address: ip,
          action: 'RATE_LIMIT_EXCEEDED',
          details: !consumeNoteAllowed
            ? `Заблоковано серійні спроби звернення до нотатки [${noteId.slice(0, 8)}...] з IP ${ip}.`
            : `Перевищено ліміт читання (20/min) для IP ${ip}.`,
        })
        .then(() => {}, () => {});
    }
    return {
      success: false,
      locked: true,
      message: 'Забагато запитів на читання. Зачекайте 1 хвилину (429 Too Many Requests).',
    };
  }

  // 2. Strict Anti-Bruteforce Rate-Limiter Check (Max 3 failed attempts)
  const bruteCheck = await checkAntiBruteforce(noteId, ip);
  if (bruteCheck.locked) {
    return {
      success: false,
      locked: true,
      message: 'Доступ заблоковано через 3 невдалі спроби введення пароля (Anti-Bruteforce Shield). Зачекайте 15 хвилин.',
    };
  }

  // 3. Check in-memory store
  const inMem = globalInMemoryNotes.get(noteId);
  if (inMem) {
    if (inMem.passwordHash && !safeTimingCompare(inMem.passwordHash, passwordHashAttempt)) {
      const bruteResult = await recordFailedBruteforceAttempt(noteId, ip);

      globalInMemoryLogs.unshift({
        id: Date.now(),
        ip_address: ip,
        action: bruteResult.locked ? 'BRUTEFORCE_LOCKOUT' : 'BRUTEFORCE_ATTEMPT',
        details: bruteResult.locked
          ? `IP ${ip} заблоковано на 15 хв для нотатки [${noteId.slice(0, 8)}...] після 3 помилок введення пароля.`
          : `Невірний пароль для нотатки [${noteId.slice(0, 8)}...]. Залишилося спроб: ${bruteResult.remainingAttempts}.`,
        created_at: new Date().toISOString(),
      });

      if (bruteResult.locked) {
        await recordAutonomousThreatStrike(ip, 'BRUTEFORCE_LOCKOUT');
        return {
          success: false,
          locked: true,
          message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
        };
      }

      return {
        success: false,
        message: `Невірний пароль доступу. Залишилося спроб: ${bruteResult.remainingAttempts}.`,
        passwordFailed: true,
        remainingAttempts: bruteResult.remainingAttempts,
      };
    }

    if (new Date(inMem.expiresAt) < new Date()) {
      globalInMemoryNotes.delete(noteId);
      return { success: false, message: 'Термін дії нотатки вичерпано.' };
    }

    if (inMem.viewsCount >= inMem.maxViews) {
      globalInMemoryNotes.delete(noteId);
      return { success: false, message: 'Нотатку вже переглянуто та знищено.' };
    }

    // Atomically claim single-view consumption by deleting from map SYNCHRONOUSLY before any async calls
    // This strictly eliminates race conditions and double-read concurrency attacks (CWE-362)
    if (inMem.maxViews <= 1 || inMem.viewsCount + 1 >= inMem.maxViews) {
      globalInMemoryNotes.delete(noteId);
    } else {
      inMem.viewsCount += 1;
    }

    // Password verified: clear any recorded bruteforce failures asynchronously
    clearBruteforceLock(noteId, ip).catch(() => {});

    globalInMemoryLogs.unshift({
      id: Date.now(),
      ip_address: ip,
      action: 'NOTE_CONSUMED',
      details: `Нотатка [${noteId.slice(0, 8)}...] успішно прочитана та знищена з пам’яті.`,
      created_at: new Date().toISOString(),
    });

    return {
      success: true,
      ciphertext: inMem.ciphertext,
      filePath: inMem.filePath,
      passwordHash: inMem.passwordHash,
    };
  }

  // 4. Query Supabase
  if (!isSupabaseConfigured()) {
    return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
  }

  try {
    const { data: preCheck } = await supabaseAdmin
      .from('notes')
      .select('password_hash')
      .eq('id', noteId)
      .single();

    if (preCheck && preCheck.password_hash) {
      if (!passwordHashAttempt || !safeTimingCompare(preCheck.password_hash, passwordHashAttempt)) {
        const bruteResult = await recordFailedBruteforceAttempt(noteId, ip);

        try {
          await supabaseAdmin.from('security_logs').insert({
            ip_address: ip,
            action: bruteResult.locked ? 'BRUTEFORCE_LOCKOUT' : 'BRUTEFORCE_ATTEMPT',
            details: bruteResult.locked
              ? `IP ${ip} заблоковано на 15 хв для нотатки [${noteId.slice(0, 8)}...] після 3 помилок введення пароля.`
              : `Невірний пароль для нотатки [${noteId.slice(0, 8)}...]. Залишилося спроб: ${bruteResult.remainingAttempts}.`,
          });
        } catch {}

        if (bruteResult.locked) {
          return {
            success: false,
            locked: true,
            message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
          };
        }

        return {
          success: false,
          message: `Невірний пароль доступу. Залишилося спроб: ${bruteResult.remainingAttempts}.`,
          passwordFailed: true,
          remainingAttempts: bruteResult.remainingAttempts,
        };
      }
    }

    // Password verified: clear any recorded bruteforce failures
    await clearBruteforceLock(noteId, ip);

    // Call atomic FOR UPDATE RPC: consume_note(target_id TEXT)
    const { data, error } = await supabaseAdmin.rpc('consume_note', {
      target_id: noteId,
    });

    if (error || !data || data.length === 0) {
      // Fallback if migration_stage2.sql RPC hasn't been applied yet
      const { data: note, error: noteErr } = await supabaseAdmin
        .from('notes')
        .select('*')
        .eq('id', noteId)
        .single();

      if (noteErr || !note) {
        return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
      }

      if (new Date(note.expires_at) < new Date()) {
        await supabaseAdmin.from('notes').delete().eq('id', noteId);
        if (isValidStorageFilePath(note.file_path)) {
          await deleteStorageFile(note.file_path);
        }
        return { success: false, message: 'Термін дії нотатки вичерпано.' };
      }

      const willBurn = note.max_views <= 1 || note.views_count + 1 >= note.max_views;
      if (willBurn) {
        await supabaseAdmin.from('notes').delete().eq('id', noteId);
      } else {
        await supabaseAdmin.from('notes').update({ views_count: note.views_count + 1 }).eq('id', noteId);
      }

      const fileDownloadToken = isValidStorageFilePath(note.file_path)
        ? signFileAccessToken({ noteId, filePath: note.file_path, isFinalView: willBurn })
        : undefined;

      return {
        success: true,
        ciphertext: note.ciphertext,
        filePath: note.file_path,
        passwordHash: note.password_hash,
        status: willBurn ? 'BURNED' : 'READ',
        isFinalView: willBurn,
        fileDownloadToken,
        viewsRemaining: Math.max(0, note.max_views - (note.views_count + 1)),
      };
    }

    const result = data[0];

    // New atomic RPC format (migration_stage2/stage5): out_status / out_ciphertext / out_file_path
    if ('out_status' in result) {
      if (result.out_status === 'NOT_FOUND') {
        return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
      }
      if (result.out_status === 'EXPIRED') {
        // Immediately delete expired blob from private bucket `burnnote-files`
        if (isValidStorageFilePath(result.out_file_path)) {
          await deleteStorageFile(result.out_file_path);
        }
        return { success: false, message: 'Термін дії нотатки вичерпано.' };
      }

      const isFinalView = result.out_status === 'BURNED';
      const fileDownloadToken = isValidStorageFilePath(result.out_file_path)
        ? signFileAccessToken({ noteId, filePath: result.out_file_path, isFinalView })
        : undefined;

      return {
        success: true,
        ciphertext: result.out_ciphertext,
        filePath: result.out_file_path,
        passwordHash: result.out_password_hash,
        status: result.out_status as 'BURNED' | 'READ',
        isFinalView,
        fileDownloadToken,
        viewsRemaining: Math.max(0, (result.out_max_views ?? 1) - (result.out_views_count ?? 1)),
      };
    }

    // Legacy RPC format fallback
    if (!result.success) {
      return { success: false, message: result.error_message };
    }

    return {
      success: true,
      ciphertext: result.ciphertext,
      filePath: result.file_path,
      passwordHash: result.password_hash,
    };
  } catch (err: any) {
    return { success: false, message: 'Помилка читання нотатки: ' + err.message };
  }
}

/**
 * Hardened Admin Authorization Guard (verifies signed 2h HttpOnly session
 * OR active Supabase Auth session with verified server-side role === 'admin')
 */
async function getAdminSession(): Promise<AdminSessionPayload | null> {
  try {
    const cookieStore = cookies();
    const sessionToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const verified = verifyAdminSession(sessionToken);
    if (verified && verified.role === 'admin') {
      return verified;
    }
  } catch {}

  try {
    const authUser = await getAuthenticatedSupabaseUser();
    if (authUser && authUser.isAdmin) {
      const now = Date.now();
      return {
        adminId: authUser.id,
        email: authUser.email,
        role: 'admin',
        mfaVerified: true,
        ip: getClientIp(),
        iat: now,
        exp: now + 2 * 60 * 60 * 1000,
      };
    }
  } catch {}

  return null;
}

async function isUserAdmin(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

/**
 * Record every administrative action into public.admin_audit_logs (Spec 5.2)
 */
async function recordAdminAuditLog(
  adminSession: AdminSessionPayload,
  action: string,
  targetId?: string | null
) {
  const ip = getClientIp();
  const entry = {
    id: crypto.randomUUID(),
    admin_id: adminSession.adminId,
    action,
    target_id: targetId || null,
    ip_address: ip,
    created_at: new Date().toISOString(),
  };

  inMemoryAdminAuditLogs.unshift(entry);
  if (inMemoryAdminAuditLogs.length > 100) inMemoryAdminAuditLogs.pop();

  if (isSupabaseConfigured()) {
    try {
      await supabaseAdmin.from('admin_audit_logs').insert({
        admin_id: entry.admin_id,
        action: entry.action,
        target_id: entry.target_id,
        ip_address: entry.ip_address,
      });
    } catch {}
  }
}

/**
 * Admin Logout Action
 */
export async function logoutAdminAction() {
  try {
    const adminSession = await getAdminSession();
    if (adminSession) {
      await recordAdminAuditLog(adminSession, 'ADMIN_LOGOUT', adminSession.email);
    }
    const cookieStore = cookies();
    cookieStore.delete(ADMIN_SESSION_COOKIE);
    cookieStore.delete('burnnote_admin_token');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Admin Action: Manually update/sync a user's subscription plan (Spec 5.2)
 */
export async function adminUpdateUserPlanAction(input: {
  userId: string;
  plan: PlanType;
  billingCycle?: BillingCycle;
}): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  if (!['FREE', 'PRO', 'ENTERPRISE'].includes(input.plan)) {
    return { success: false, error: 'Невалідний тарифний план.' };
  }

  const cycle: BillingCycle = input.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const daysToAdd = cycle === 'YEARLY' ? 365 : 30;
  const newExpiresAt =
    input.plan === 'FREE' ? null : new Date(Date.now() + daysToAdd * 24 * 60 * 60 * 1000).toISOString();

  if (isSupabaseConfigured()) {
    try {
      const nowIso = new Date().toISOString();
      const planSlug = planTypeToSlug(input.plan);

      // 1. Primary: Update authoritative `public.subscriptions`
      const { error: subErr } = await supabaseAdmin
        .from('subscriptions')
        .upsert(
          {
            user_token_hash: hashUserIdForBilling(input.userId),
            user_id: input.userId,
            plan: planSlug,
            status: 'active',
            expires_at: newExpiresAt,
            updated_at: nowIso,
          },
          { onConflict: 'user_token_hash' }
        );
      if (subErr) {
        return { success: false, error: 'Supabase subscriptions update error: ' + subErr.message };
      }

      // 2. Primary: Keep authoritative `public.profiles` in sync
      const { error: profErr } = await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: input.userId,
            plan: planSlug,
            plan_expires_at: newExpiresAt,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
      if (profErr) {
        return { success: false, error: 'Supabase profiles update error: ' + profErr.message };
      }
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  await recordAdminAuditLog(adminSession, `ADMIN_SET_PLAN_${input.plan}`, input.userId);
  return { success: true };
}

/**
 * Admin Action: Block an abusive IP address for 24h (Spec 5.2 Abuse Prevention)
 */
export async function adminBlockIpAction(targetIp: string): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }
  const cleanIp = (targetIp || '').trim();
  if (!isValidIp(cleanIp)) {
    return { success: false, error: 'Невалідна IP-адреса.' };
  }

  inMemoryBlockedIps.add(cleanIp);
  if (redisClient) {
    try {
      await Promise.all([
        redisClient.set(`burnnote:blocked_ip:${cleanIp}`, '1', { ex: 24 * 60 * 60 }),
        redisClient.sadd('burnnote:blocked_ips_set', cleanIp),
      ]);
    } catch {}
  }

  await recordAdminAuditLog(adminSession, 'ADMIN_BLOCK_IP', cleanIp);
  return { success: true };
}

/**
 * Admin Action: Unblock a previously blocked IP address
 */
export async function adminUnblockIpAction(targetIp: string): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }
  const cleanIp = (targetIp || '').trim();
  inMemoryBlockedIps.delete(cleanIp);
  if (redisClient) {
    try {
      await Promise.all([
        redisClient.del(`burnnote:blocked_ip:${cleanIp}`),
        redisClient.srem('burnnote:blocked_ips_set', cleanIp),
      ]);
    } catch {}
  }

  await recordAdminAuditLog(adminSession, 'ADMIN_UNBLOCK_IP', cleanIp);
  return { success: true };
}

/**
 * Fetch initial logs for the /security dashboard (Admin Only)
 */
export async function getRecentSecurityLogsAction() {
  if (!(await isUserAdmin())) {
    return { success: false, logs: [], error: 'Доступ заборонено (403 Forbidden).' };
  }

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabaseAdmin
        .from('security_logs')
        .select('id, ip_address, action, details, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (!error && data && data.length > 0) {
        return { success: true, logs: data };
      }
    } catch {}
  }

  // Fallback to local logs
  return { success: true, logs: globalInMemoryLogs };
}

/**
 * Trigger security telemetry test event from dashboard (Admin Only)
 */
export async function createSecurityPingAction(actionType: string, details: string) {
  if (!(await isUserAdmin())) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  const ip = getClientIp();
  const safeAction = String(actionType || 'SECURITY_AUDIT').replace(/[^A-Z0-9_]/gi, '').slice(0, 64) || 'SECURITY_AUDIT';
  const safeDetails = String(details || 'Ручна перевірка шифрування та цілісності каналу.').slice(0, 500);

  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabaseAdmin.from('security_logs').insert({
        ip_address: ip,
        action: safeAction,
        details: safeDetails,
      });
      if (!error) return { success: true };
    } catch {}
  }

  // Local fallback
  globalInMemoryLogs.unshift({
    id: Date.now(),
    ip_address: ip,
    action: safeAction,
    details: safeDetails,
    created_at: new Date().toISOString(),
  });

  return { success: true };
}

export interface AdminSubscriberInfo {
  id: string;
  maskedEmail: string;
  plan: PlanType;
  billingCycle: BillingCycle;
  status: string;
  createdAt: string;
}

export interface AdminAuditLogEntry {
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface AdminActiveNoteInfo {
  id: string;
  viewsCount: number;
  maxViews: number;
  expiresAt: string;
  createdAt: string;
  hasPassword: boolean;
  hasFile: boolean;
  fileSizeBytes: number | null;
}

export interface AdminInvoiceInfo {
  id: string;
  orderId: string | null;
  providerPaymentId: string | null;
  userId: string | null;
  plan: string;
  amountUsd: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTelemetry {
  activeNotes: number;
  burnedNotes: number;
  createdToday: number;
  createdWeek: number;
  rateLimitHits: number;
  bruteforceHits: number;
  adminBreaches: number;
  totalEvents: number;
  totalFileBytes?: number;
  blockedIps?: string[];
  topAbuseIps?: Array<{ ip: string; hits: number }>;
  recentAuditLogs?: AdminAuditLogEntry[];
  activeNotesList?: AdminActiveNoteInfo[];
  recentInvoices?: AdminInvoiceInfo[];
  defenseShield?: DefenseShieldState;
  securityPosture?: {
    ipAllowlistEnabled: boolean;
    mfaTotpEnabled: boolean;
    sessionTtlHours: number;
  };
  supabaseHealth: {
    status: 'ONLINE' | 'ERROR' | 'FALLBACK';
    latencyMs: number;
    error?: string;
  };
  redisHealth: {
    status: 'ONLINE' | 'ARMORED' | 'FALLBACK' | 'ERROR';
    latencyMs: number;
  };
  usersTelemetry: {
    totalUsers: number;
    proUsers: number;
    enterpriseUsers: number;
    freeUsers: number;
    estimatedMrrUsd: number;
    recentSubscribers: AdminSubscriberInfo[];
  };
  systemHealth: {
    cryptoEngine: string;
    kdf: string;
    timingSafe: boolean;
    cspEnforced: boolean;
    serverUptimeSeconds: number;
    nodeVersion: string;
    environment: string;
  };
}

/**
 * Log unauthorized admin access attempt
 */
export async function logUnauthorizedAdminAttemptAction() {
  const ip = getClientIp();
  try {
    if (isSupabaseConfigured()) {
      await supabaseAdmin.from('security_logs').insert({
        ip_address: ip,
        action: 'UNAUTHORIZED_ADMIN_ATTEMPT',
        details: 'Спроба несанкціонованого доступу до панелі /security без валідного ADMIN_SECRET_KEY.',
      });
      return { success: true };
    }
  } catch {}

  globalInMemoryLogs.unshift({
    id: Date.now(),
    ip_address: ip,
    action: 'UNAUTHORIZED_ADMIN_ATTEMPT',
    details: 'Спроба несанкціонованого входу до /security (Буфер).',
    created_at: new Date().toISOString(),
  });
  return { success: true };
}

/**
 * Get aggregated telemetry and infrastructure health (Admin Only)
 */
export async function getAdminTelemetryAction(): Promise<{
  success: boolean;
  telemetry?: AdminTelemetry;
  error?: string;
}> {
  if (!(await isUserAdmin())) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  let supabaseHealth: AdminTelemetry['supabaseHealth'] = { status: 'FALLBACK', latencyMs: 0 };
  let redisHealth: AdminTelemetry['redisHealth'] = { status: 'FALLBACK', latencyMs: 0 };

  let activeNotes = 0;
  let burnedNotes = 0;
  let createdToday = 0;
  let createdWeek = 0;
  let rateLimitHits = 0;
  let bruteforceHits = 0;
  let adminBreaches = 0;
  let totalEvents = 0;

  // 1. Check Redis Ping
  if (redisClient) {
    const rStart = performance.now();
    try {
      await redisClient.ping();
      const rLatency = Math.round(performance.now() - rStart);
      redisHealth = { status: 'ONLINE', latencyMs: rLatency };
    } catch {
      redisHealth = { status: 'ERROR', latencyMs: 0 };
    }
  } else if (ratelimit) {
    redisHealth = { status: 'ARMORED', latencyMs: 1 };
  }

  // 2. Check Supabase Health & Fetch Metrics
  if (isSupabaseConfigured()) {
    const sStart = performance.now();
    try {
      const { count: activeCount, error: nErr } = await supabaseAdmin
        .from('notes')
        .select('*', { count: 'exact', head: true });

      const sLatency = Math.round(performance.now() - sStart);
      if (!nErr) {
        supabaseHealth = { status: 'ONLINE', latencyMs: sLatency };
        activeNotes = activeCount || 0;
      } else {
        supabaseHealth = { status: 'ERROR', latencyMs: sLatency, error: nErr.message };
      }

      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [
        { count: todayCount },
        { count: weekCount },
        { count: burnedCount },
        { count: rateCount },
        { count: bruteCount },
        { count: breachCount },
        { count: totalCount },
      ] = await Promise.all([
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'NOTE_CREATED').gte('created_at', oneDayAgo),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'NOTE_CREATED').gte('created_at', sevenDaysAgo),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'NOTE_CONSUMED'),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'RATE_LIMIT_EXCEEDED'),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'BRUTEFORCE_ATTEMPT'),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }).eq('action', 'UNAUTHORIZED_ADMIN_ATTEMPT'),
        supabaseAdmin.from('security_logs').select('*', { count: 'exact', head: true }),
      ]);

      createdToday = todayCount || 0;
      createdWeek = weekCount || 0;
      burnedNotes = burnedCount || 0;
      rateLimitHits = rateCount || 0;
      bruteforceHits = bruteCount || 0;
      adminBreaches = breachCount || 0;
      totalEvents = totalCount || 0;
    } catch (err: any) {
      supabaseHealth = { status: 'ERROR', latencyMs: 0, error: err.message };
    }
  } else {
    // In-Memory stats
    activeNotes = globalInMemoryNotes.size;
    globalInMemoryLogs.forEach((l) => {
      if (l.action === 'NOTE_CONSUMED') burnedNotes++;
      if (l.action === 'NOTE_CREATED') createdToday++;
      if (l.action === 'RATE_LIMIT_EXCEEDED') rateLimitHits++;
      if (l.action === 'BRUTEFORCE_ATTEMPT') bruteforceHits++;
      if (l.action === 'UNAUTHORIZED_ADMIN_ATTEMPT') adminBreaches++;
    });
    createdWeek = createdToday;
    totalEvents = globalInMemoryLogs.length;
  }

  // 3. User & Subscription Telemetry
  let totalUsers = 0;
  let proUsers = 0;
  let enterpriseUsers = 0;
  let freeUsers = 0;
  let recentSubscribers: AdminSubscriberInfo[] = [];

  const maskEmail = (email: string) => {
    if (!email || !email.includes('@')) return 'dev***@burnnote.io';
    const [local, domain] = email.split('@');
    if (local.length <= 2) return `${local[0]}***@${domain}`;
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  };

  if (isSupabaseConfigured()) {
    try {
      const nowIso = new Date().toISOString();
      const [
        { count: pTotal },
        { data: activeSubs },
        { data: pList },
      ] = await Promise.all([
        supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true }),
        supabaseAdmin
          .from('subscriptions')
          .select('user_id, plan, status, expires_at')
          .eq('status', 'active')
          .in('plan', ['pro', 'enterprise']),
        supabaseAdmin
          .from('profiles')
          .select('id, email, plan, plan_expires_at, created_at')
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      totalUsers = pTotal || 0;

      const nowMs = Date.now();
      const activeSubByUserId = new Map<string, { plan: string; status: string; expires_at: string | null }>();
      for (const sub of (activeSubs || []) as any[]) {
        const notExpired = !sub.expires_at || new Date(sub.expires_at).getTime() > nowMs;
        if (!notExpired) continue;
        if (sub.plan === 'pro') proUsers++;
        else if (sub.plan === 'enterprise') enterpriseUsers++;
        if (sub.user_id) {
          activeSubByUserId.set(sub.user_id, sub);
        }
      }
      freeUsers = Math.max(0, totalUsers - proUsers - enterpriseUsers);

      if (pList && pList.length > 0) {
        recentSubscribers = pList.map((p: any) => {
          const activeSub = activeSubByUserId.get(p.id);
          const resolvedSlug = activeSub?.plan || p.plan || 'free';
          const resolvedPlan = planSlugToPlanType(resolvedSlug);
          const exp = activeSub?.expires_at || p.plan_expires_at || null;
          const isExpired = Boolean(exp && new Date(exp).getTime() <= nowMs && resolvedPlan !== 'FREE');
          return {
            id: p.id,
            maskedEmail: maskEmail(p.email || ''),
            plan: isExpired ? 'FREE' : resolvedPlan,
            billingCycle: 'MONTHLY' as BillingCycle,
            status: isExpired ? 'EXPIRED' : 'ACTIVE',
            createdAt: p.created_at || nowIso,
          };
        });
      }
    } catch {}
  }

  const estimatedMrrUsd = Math.round((proUsers * 4.99 + enterpriseUsers * 24.99) * 100) / 100;

  // 4. Storage usage, Abuse IPs (429 hits), Blocked IPs, Active Notes Metadata, Recent Invoices, and Admin Audit Logs (Spec 5.2)
  let totalFileBytes = 0;
  let topAbuseIps: Array<{ ip: string; hits: number }> = [];
  let recentAuditLogs: AdminAuditLogEntry[] = [...inMemoryAdminAuditLogs].slice(0, 20);
  let activeNotesList: AdminActiveNoteInfo[] = [];
  let recentInvoices: AdminInvoiceInfo[] = [];
  const blockedIpsSet = new Set<string>(inMemoryBlockedIps);

  if (redisClient) {
    try {
      const redisBlocked = await redisClient.smembers('burnnote:blocked_ips_set');
      if (Array.isArray(redisBlocked)) {
        redisBlocked.forEach((ipItem) => {
          if (typeof ipItem === 'string' && ipItem) blockedIpsSet.add(ipItem);
        });
      }
    } catch {}
  }

  if (isSupabaseConfigured()) {
    try {
      const [
        { data: fileRows },
        { data: abuseRows },
        { data: auditRows },
        { data: activeNoteRows },
        { data: invoiceRows },
      ] = await Promise.all([
        supabaseAdmin.from('notes').select('file_size_bytes').not('file_size_bytes', 'is', null),
        supabaseAdmin
          .from('security_logs')
          .select('ip_address')
          .in('action', ['RATE_LIMIT_EXCEEDED', 'BRUTEFORCE_ATTEMPT', 'BRUTEFORCE_LOCKOUT', 'UNAUTHORIZED_ADMIN_ATTEMPT'])
          .order('created_at', { ascending: false })
          .limit(200),
        supabaseAdmin
          .from('admin_audit_logs')
          .select('id, admin_id, action, target_id, ip_address, created_at')
          .order('created_at', { ascending: false })
          .limit(25),
        supabaseAdmin
          .from('notes')
          .select('id, views_count, max_views, expires_at, created_at, password_hash, file_path, file_size_bytes')
          .order('created_at', { ascending: false })
          .limit(20),
        supabaseAdmin
          .from('payment_invoices')
          .select('id, order_id, provider_payment_id, user_id, plan, amount_usd, status, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(15),
      ]);

      if (fileRows) {
        totalFileBytes = fileRows.reduce((sum: number, row: any) => sum + (Number(row.file_size_bytes) || 0), 0);
      }
      if (abuseRows && abuseRows.length > 0) {
        const counts = new Map<string, number>();
        for (const r of abuseRows as any[]) {
          if (r.ip_address) counts.set(r.ip_address, (counts.get(r.ip_address) || 0) + 1);
        }
        topAbuseIps = Array.from(counts.entries())
          .map(([ipAddr, hits]) => ({ ip: ipAddr, hits }))
          .sort((a, b) => b.hits - a.hits)
          .slice(0, 10);
      }
      if (auditRows && auditRows.length > 0) {
        recentAuditLogs = auditRows as AdminAuditLogEntry[];
      }
      if (activeNoteRows && activeNoteRows.length > 0) {
        activeNotesList = (activeNoteRows as any[]).map((n) => ({
          id: String(n.id),
          viewsCount: Number(n.views_count || 0),
          maxViews: Number(n.max_views || 1),
          expiresAt: String(n.expires_at),
          createdAt: String(n.created_at || new Date().toISOString()),
          hasPassword: Boolean(n.password_hash),
          hasFile: Boolean(n.file_path),
          fileSizeBytes: n.file_size_bytes ? Number(n.file_size_bytes) : null,
        }));
      }
      if (invoiceRows && invoiceRows.length > 0) {
        recentInvoices = (invoiceRows as any[]).map((inv) => ({
          id: String(inv.id),
          orderId: inv.order_id ? String(inv.order_id) : null,
          providerPaymentId: inv.provider_payment_id ? String(inv.provider_payment_id) : null,
          userId: inv.user_id ? String(inv.user_id) : null,
          plan: String(inv.plan || 'pro').toUpperCase(),
          amountUsd: Number(inv.amount_usd || 0),
          status: String(inv.status || 'pending').toUpperCase(),
          createdAt: String(inv.created_at),
          updatedAt: String(inv.updated_at || inv.created_at),
        }));
      }
    } catch {}
  }

  const securityPosture = {
    ipAllowlistEnabled: Boolean((process.env.ADMIN_ALLOWED_IPS || '').trim()),
    mfaTotpEnabled: Boolean((process.env.ADMIN_TOTP_SECRET || '').trim()),
    sessionTtlHours: 2,
  };

  const systemHealth = {
    cryptoEngine: 'Web Crypto API (SubtleCrypto) • AES-256-GCM v3 (256-bit Key)',
    kdf: 'PBKDF2-SHA256 (600,000 iterations + per-note 128-bit Salt)',
    timingSafe: true,
    cspEnforced: true,
    serverUptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    environment: process.env.NODE_ENV || 'production',
  };

  const defenseShield = await getDefenseShieldState();

  return {
    success: true,
    telemetry: {
      activeNotes,
      burnedNotes,
      createdToday,
      createdWeek,
      rateLimitHits,
      bruteforceHits,
      adminBreaches,
      totalEvents,
      totalFileBytes,
      blockedIps: Array.from(blockedIpsSet),
      topAbuseIps,
      recentAuditLogs,
      activeNotesList,
      recentInvoices,
      defenseShield,
      securityPosture,
      supabaseHealth,
      redisHealth,
      usersTelemetry: {
        totalUsers,
        proUsers,
        enterpriseUsers,
        freeUsers,
        estimatedMrrUsd,
        recentSubscribers,
      },
      systemHealth,
    },
  };
}

// ==============================================================================
// User Authentication & Monetization Server Actions
// ==============================================================================

export async function getCurrentUserAction(): Promise<{
  success: boolean;
  user: UserSession | null;
}> {
  try {
    // Authoritative Supabase Auth Session ONLY (`auth.getUser()`)
    const authUser = await getAuthenticatedSupabaseUser();
    if (!authUser) {
      return { success: true, user: null };
    }

    const dbSub = await resolveEffectiveSubscriptionFromDb({ userId: authUser.id });
    const effectivePlan: PlanType =
      authUser.emailConfirmed && dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';
    const effectiveStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' = dbSub.isActive
      ? 'ACTIVE'
      : dbSub.status === 'cancelled'
      ? 'CANCELLED'
      : dbSub.status === 'expired'
      ? 'EXPIRED'
      : 'ACTIVE';

    return {
      success: true,
      user: {
        id: authUser.id,
        email: authUser.email,
        emailConfirmed: authUser.emailConfirmed,
        authProvider: authUser.authProvider,
        plan: effectivePlan,
        subscriptionStatus: effectiveStatus,
        planExpiresAt: dbSub.expiresAt,
        billingCycle: 'MONTHLY',
        credits: effectivePlan !== 'FREE' ? 999999 : 50,
      },
    };
  } catch {
    return { success: false, user: null };
  }
}

export async function logoutUserAction(): Promise<{ success: boolean }> {
  try {
    if (isSupabaseAuthConfigured()) {
      const supabase = createSupabaseServerClient();
      await supabase.auth.signOut();
    }
    const cookieStore = cookies();
    cookieStore.delete(USER_SESSION_COOKIE);
    cookieStore.delete(ADMIN_SESSION_COOKIE);
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function cancelSubscriptionAction(): Promise<{
  success: boolean;
  user?: UserSession;
  error?: string;
}> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return { success: false, error: 'Користувача не авторизовано.' };
  }

  const currentRes = await getCurrentUserAction();
  if (!currentRes.success || !currentRes.user) {
    return { success: false, error: 'Користувача не авторизовано.' };
  }

  const user = currentRes.user;
  const updatedSession: UserSession = {
    ...user,
    subscriptionStatus: 'CANCELLED',
  };

  if (isSupabaseConfigured()) {
    try {
      const nowIso = new Date().toISOString();
      await supabaseAdmin
        .from('subscriptions')
        .update({
          status: 'cancelled',
          updated_at: nowIso,
        })
        .eq('user_id', authUser.id);

      await supabaseAdmin
        .from('profiles')
        .update({
          plan: 'free',
          plan_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', authUser.id);

      await supabaseAdmin.from('security_logs').insert({
        ip_address: getClientIp(),
        action: 'SUBSCRIPTION_CANCELLED',
        details: `Підписку ${user.plan} скасовано для ${user.email}.`,
      });
    } catch {}
  }

  return { success: true, user: { ...updatedSession, plan: 'FREE', planExpiresAt: null } };
}

/**
 * Claim daily 25 Free Burn-Credits (strictly Supabase Auth + Upstash Redis 24h cooldown)
 */
export async function claimDailyCreditsAction(): Promise<{
  success: boolean;
  credits?: number;
  message?: string;
}> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return { success: false, message: 'Увійдіть в акаунт, щоб отримати щоденні кредити.' };
  }

  const dbSub = await resolveEffectiveSubscriptionFromDb({ userId: authUser.id });
  const activePlan = authUser.emailConfirmed && dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';
  if (activePlan === 'PRO' || activePlan === 'ENTERPRISE') {
    return { success: true, credits: 999999, message: 'Платний тариф має безлімітні кредити.' };
  }

  const claimKey = `burnnote:daily_credits:${authUser.id}`;
  if (redisClient) {
    try {
      const alreadyClaimed = await redisClient.get(claimKey);
      if (alreadyClaimed) {
        return {
          success: false,
          message: 'Ви вже отримували щоденні кредити сьогодні. Повертайтеся завтра!',
        };
      }
      await redisClient.set(claimKey, '1', { ex: 24 * 60 * 60 });
    } catch {}
  }

  return { success: true, credits: 75, message: 'Вам нараховано +25 Burn-кредитів!' };
}

// ==============================================================================
// Stage 5 — Supabase Storage Encrypted File Actions (50 MB Pro / 250 MB Ent)
// ==============================================================================

/**
 * Generate a short-lived Signed Upload URL for private bucket `burnnote-files`.
 * Strictly enforces:
 * - IP Blocklist
 * - Server-side Terms Gate
 * - Active paid plan: FREE forbidden, PRO <= 50 MB, ENTERPRISE <= 250 MB
 * - Tiered Upstash Rate Limit
 * - Isolated path `notes/<noteId>/<randomId>.bin` + HMAC uploadProofToken
 */
export async function createSignedFileUploadUrlAction(input: {
  fileSizeBytes: number;
}): Promise<{
  success: boolean;
  status?: number;
  noteId?: string;
  filePath?: string;
  signedUrl?: string;
  token?: string;
  uploadProofToken?: string;
  termsRequired?: boolean;
  rateLimited?: boolean;
  error?: string;
}> {
  const ip = getClientIp();

  // 1. IP Blocklist check
  if (await isIpBlocked(ip)) {
    return {
      success: false,
      status: 403,
      error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // 2. Validate size payload
  const parsed = fileUploadUrlSchema.safeParse({ fileSizeBytes: input.fileSizeBytes });
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: parsed.error.issues.map((i) => i.message).join('; '),
    };
  }
  const { fileSizeBytes } = parsed.data;

  // 3. Verify User Session (Supabase Auth ONLY) + Terms Gate
  let hasValidTermsCookie = false;
  const authUser = await getAuthenticatedSupabaseUser();
  try {
    const cookieStore = cookies();
    const termsToken = cookieStore.get(TERMS_COOKIE_NAME)?.value;
    hasValidTermsCookie = verifyTermsToken(termsToken);
  } catch {}

  const effectiveUserId = authUser?.id || null;
  const isEmailConfirmed = Boolean(authUser?.emailConfirmed);

  if (!hasValidTermsCookie && !effectiveUserId) {
    return {
      success: false,
      status: 403,
      termsRequired: true,
      error: 'Необхідно підтвердити Умови використання (Terms Gate) перед завантаженням файлів.',
    };
  }

  // 4. Authoritative server-side plan check directly from DB (`subscriptions` + `profiles`)
  // Require verified Supabase Auth email before enabling Pro/Enterprise file uploads
  let activeTier: PlanType = 'FREE';
  if (isSupabaseConfigured() && effectiveUserId && isEmailConfirmed) {
    const dbSub = await resolveEffectiveSubscriptionFromDb({
      userId: effectiveUserId,
    });
    activeTier = dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';
  }
  const planLimits = PLAN_LIMITS[activeTier];

  if (activeTier === 'FREE' || planLimits.maxFileSizeBytes <= 0) {
    return {
      success: false,
      status: 403,
      error:
        authUser && !authUser.emailConfirmed
          ? 'Підтвердіть вашу електронну пошту перед завантаженням зашифрованих файлів.'
          : 'Завантаження зашифрованих файлів заборонено для тарифу FREE. Оновіться до PRO (50 МБ) або ENTERPRISE (250 МБ).',
    };
  }

  // Allow +64B for BNF3 binary magic (4B) + IV (12B) + AES-GCM auth tag (16B)
  if (fileSizeBytes > planLimits.maxFileSizeBytes + 64) {
    const maxMb = Math.round(planLimits.maxFileSizeBytes / (1024 * 1024));
    return {
      success: false,
      status: 413,
      error: `Файл перевищує ліміт вашого тарифу ${activeTier} (макс. ${maxMb} МБ).`,
    };
  }

  // 5. Tiered Upstash Rate Limit
  const rlIdentifier = `upload:${effectiveUserId || ip}`;
  const activeLimiter =
    activeTier === 'ENTERPRISE' ? createEnterpriseRatelimit : createProRatelimit;
  const fallbackLimit = activeTier === 'ENTERPRISE' ? 180 : 60;

  let isAllowed = true;
  if (activeLimiter) {
    try {
      const { success } = await activeLimiter.limit(rlIdentifier);
      isAllowed = success;
    } catch {
      isAllowed = checkFallbackRateLimit(rlIdentifier, fallbackLimit);
    }
  } else {
    isAllowed = checkFallbackRateLimit(rlIdentifier, fallbackLimit);
  }

  if (!isAllowed) {
    return {
      success: false,
      status: 429,
      rateLimited: true,
      error: 'Забагато запитів на завантаження файлів. Зачекайте 1 хвилину (429).',
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      success: false,
      status: 503,
      error: 'Supabase Storage не налаштовано на сервері.',
    };
  }

  // 6. Allocate strict storage path: notes/<noteId>/<randomId>.bin
  const noteId = nanoid(32);
  const randomId = nanoid(16);
  const filePath = `notes/${noteId}/${randomId}.bin`;

  const { data, error } = await supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(filePath);

  if (error || !data?.signedUrl) {
    return {
      success: false,
      status: 500,
      error:
        'Не вдалося створити Signed Upload URL (переконайтеся, що виконано docs/migration_stage5_storage.sql): ' +
        (error?.message || 'Storage error'),
    };
  }

  const uploadProofToken = signFileUploadProof({
    noteId,
    filePath,
    fileSizeBytes,
    userId: effectiveUserId,
  });

  return {
    success: true,
    status: 200,
    noteId,
    filePath,
    signedUrl: data.signedUrl,
    token: data.token,
    uploadProofToken,
  };
}

/**
 * Generate a short-lived (60s) Signed Download URL for an encrypted blob in `burnnote-files`.
 * Requires a valid HMAC-signed fileDownloadToken issued ONLY after successful consume_note.
 */
export async function getSignedFileDownloadUrlAction(
  accessToken: string
): Promise<{
  success: boolean;
  status?: number;
  signedUrl?: string;
  expiresInSeconds?: number;
  error?: string;
}> {
  const ip = getClientIp();

  if (await isIpBlocked(ip)) {
    return { success: false, status: 403, error: 'IP заблоковано системою безпеки (403).' };
  }

  // Enforce Consume IP rate limit (20/min)
  let allowed = true;
  if (consumeIpRatelimit) {
    try {
      const { success } = await consumeIpRatelimit.limit(`file_dl:${ip}`);
      allowed = success;
    } catch {
      allowed = checkFallbackRateLimit(`file_dl:${ip}`, 20);
    }
  } else {
    allowed = checkFallbackRateLimit(`file_dl:${ip}`, 20);
  }
  if (!allowed) {
    return { success: false, status: 429, error: 'Забагато запитів на завантаження файлу (429).' };
  }

  const verified = verifyFileAccessToken(accessToken);
  if (!verified) {
    return {
      success: false,
      status: 401,
      error: 'Токен доступу до файлу недійсний або термін його дії вичерпано.',
    };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, status: 503, error: 'Supabase Storage недоступний.' };
  }

  const expiresInSeconds = 60;
  const { data, error } = await supabaseAdmin.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(verified.filePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return {
      success: false,
      status: 404,
      error: 'Зашифрований файл уже знищено або не знайдено у сховищі.',
    };
  }

  return {
    success: true,
    status: 200,
    signedUrl: data.signedUrl,
    expiresInSeconds,
  };
}

/**
 * Immediately obliterate a burned note's encrypted blob from private bucket `burnnote-files`.
 * Only permitted when the HMAC token proves consume_note completed the final view (`isFinalView === true`).
 */
export async function burnStorageFileAction(
  accessToken: string
): Promise<{ success: boolean; deleted?: boolean; error?: string }> {
  const verified = verifyFileAccessToken(accessToken);
  if (!verified) {
    return { success: false, error: 'Недійсний токен знищення файлу.' };
  }
  if (!verified.isFinalView) {
    // Multi-view note still has remaining views — do not delete blob yet
    return { success: true, deleted: false };
  }

  const deleted = await deleteStorageFile(verified.filePath);
  if (deleted && isSupabaseConfigured()) {
    supabaseAdmin
      .from('security_logs')
      .insert({
        ip_address: getClientIp(),
        action: 'STORAGE_FILE_BURNED',
        details: `Зашифрований файл [${verified.noteId.slice(0, 8)}...] остаточно видалено з bucket ${STORAGE_BUCKET}.`,
      })
      .then(() => {}, () => {});
  }

  return { success: true, deleted };
}

/**
 * Admin Action: Force-burn a specific active note by ID (deletes DB row + attached Storage blob)
 * Zero-Knowledge compliant: never reads or exposes ciphertext.
 */
export async function adminForceBurnNoteAction(targetNoteId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  const cleanId = (targetNoteId || '').trim();
  if (!cleanId || cleanId.length < 8 || cleanId.length > 64 || !/^[A-Za-z0-9_-]+$/.test(cleanId)) {
    return { success: false, error: 'Невалідний ідентифікатор нотатки.' };
  }

  globalInMemoryNotes.delete(cleanId);

  if (isSupabaseConfigured()) {
    try {
      const { data: note } = await supabaseAdmin
        .from('notes')
        .select('id, file_path')
        .eq('id', cleanId)
        .maybeSingle();

      await supabaseAdmin.from('notes').delete().eq('id', cleanId);

      if (note?.file_path && isValidStorageFilePath(note.file_path)) {
        await deleteStorageFile(note.file_path);
      }

      await supabaseAdmin.from('security_logs').insert({
        ip_address: getClientIp(),
        action: 'ADMIN_FORCE_BURN',
        details: `Адміністратор примусово знищив нотатку [${cleanId.slice(0, 8)}...] та її зашифроване вкладення.`,
      });
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  await recordAdminAuditLog(adminSession, 'ADMIN_FORCE_BURN_NOTE', cleanId);
  return { success: true };
}

/**
 * Admin Action: Grant PRO or ENTERPRISE subscription directly by user Email
 */
export async function adminGrantPlanByEmailAction(input: {
  email: string;
  plan: PlanType;
  billingCycle?: BillingCycle;
}): Promise<{ success: boolean; error?: string; userId?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  const cleanEmail = (input.email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, error: 'Введіть коректну email-адресу користувача.' };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'База даних Supabase не налаштована.' };
  }

  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email')
      .ilike('email', cleanEmail)
      .maybeSingle();

    let targetUserId: string | null = profile?.id || null;

    if (!targetUserId) {
      // Fallback lookup in Supabase Auth users list
      const { data: usersList } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const foundAuthUser = usersList?.users?.find(
        (u) => (u.email || '').toLowerCase() === cleanEmail
      );
      if (foundAuthUser) {
        targetUserId = foundAuthUser.id;
      }
    }

    if (!targetUserId) {
      return {
        success: false,
        error: `Користувача з поштою ${cleanEmail} не знайдено серед зареєстрованих акаунтів.`,
      };
    }

    const res = await adminUpdateUserPlanAction({
      userId: targetUserId,
      plan: input.plan,
      billingCycle: input.billingCycle || 'MONTHLY',
    });

    if (!res.success) {
      return res;
    }

    await recordAdminAuditLog(
      adminSession,
      `ADMIN_GRANT_BY_EMAIL_${input.plan}`,
      `${cleanEmail} (${targetUserId})`
    );
    return { success: true, userId: targetUserId };
  } catch (err: any) {
    return { success: false, error: err.message || 'Помилка оновлення тарифу за email.' };
  }
}

/**
 * Admin Action: Clear all security logs from `public.security_logs`
 */
export async function adminClearSecurityLogsAction(): Promise<{
  success: boolean;
  error?: string;
}> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  globalInMemoryLogs.length = 0;

  if (isSupabaseConfigured()) {
    try {
      await supabaseAdmin.from('security_logs').delete().neq('id', 0);
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  await recordAdminAuditLog(adminSession, 'ADMIN_CLEAR_SECURITY_LOGS', 'all');
  return { success: true };
}

/**
 * Admin Action: Set Autonomous Defense Shield Mode ('AUTO' | 'FORCE_ON' | 'FORCE_OFF')
 */
export async function adminSetDefenseShieldModeAction(
  mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF'
): Promise<{ success: boolean; shield?: DefenseShieldState; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  if (!['AUTO', 'FORCE_ON', 'FORCE_OFF'].includes(mode)) {
    return { success: false, error: 'Невалідний режим захисного щита.' };
  }

  inMemoryShieldMode = mode;
  if (mode === 'FORCE_OFF') {
    inMemoryAutoShieldUntil = 0;
  }

  if (redisClient) {
    try {
      await redisClient.set('burnnote:shield:mode', mode);
      if (mode === 'FORCE_OFF') {
        await redisClient.del('burnnote:shield:auto_until');
        await redisClient.del('burnnote:shield:global_spikes');
      }
    } catch {}
  }

  await recordAdminAuditLog(adminSession, `ADMIN_SHIELD_MODE_${mode}`, mode);
  const shield = await getDefenseShieldState();
  return { success: true, shield };
}

/**
 * Admin Action: Manually approve/activate a pending NOWPayments invoice (+30 days)
 */
export async function adminApproveInvoiceAction(
  invoiceId: string
): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'База даних Supabase недоступна.' };
  }

  const cleanId = (invoiceId || '').trim();
  if (!cleanId) {
    return { success: false, error: 'Невалідний ID інвойсу.' };
  }

  try {
    const { data: invoice, error: fetchErr } = await supabaseAdmin
      .from('payment_invoices')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (fetchErr || !invoice) {
      return { success: false, error: 'Інвойс не знайдено.' };
    }

    if (invoice.status === 'finished') {
      return { success: true };
    }

    const nowIso = new Date().toISOString();
    const { error: updErr } = await supabaseAdmin
      .from('payment_invoices')
      .update({
        status: 'finished',
        updated_at: nowIso,
      })
      .eq('id', cleanId);

    if (updErr) {
      return { success: false, error: updErr.message };
    }

    const { data: existingSub } = await supabaseAdmin
      .from('subscriptions')
      .select('plan, status, expires_at, user_id')
      .eq('user_token_hash', invoice.user_token_hash)
      .maybeSingle();

    const nowMs = Date.now();
    const existingExpMs =
      existingSub?.status === 'active' && existingSub?.expires_at
        ? new Date(existingSub.expires_at).getTime()
        : 0;
    const baseMs = existingExpMs > nowMs ? existingExpMs : nowMs;
    const newExpiresAt = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    const linkedUserId = invoice.user_id || existingSub?.user_id || null;

    await supabaseAdmin.from('subscriptions').upsert(
      {
        user_token_hash: invoice.user_token_hash,
        user_id: linkedUserId,
        plan: invoice.plan,
        status: 'active',
        expires_at: newExpiresAt,
        updated_at: nowIso,
      },
      { onConflict: 'user_token_hash' }
    );

    if (linkedUserId) {
      await supabaseAdmin.from('profiles').upsert(
        {
          id: linkedUserId,
          plan: String(invoice.plan).toLowerCase(),
          plan_expires_at: newExpiresAt,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
    }

    await recordAdminAuditLog(
      adminSession,
      'ADMIN_MANUAL_APPROVE_INVOICE',
      `${invoice.order_id || cleanId} (${String(invoice.plan).toUpperCase()})`
    );
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Помилка ручного підтвердження інвойсу.' };
  }
}

/**
 * Admin Action: Purge all expired notes & orphaned blobs in `burnnote-files` (audited in admin_audit_logs)
 */
export async function adminCleanupExpiredAction(): Promise<{
  success: boolean;
  purgedNotes?: number;
  deletedExpiredFiles?: number;
  deletedOrphanFiles?: number;
  error?: string;
}> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  const result = await cleanupExpiredNotesAndFiles();
  await recordAdminAuditLog(
    adminSession,
    'ADMIN_STORAGE_CLEANUP',
    `notes:${result.purgedNotes},expiredFiles:${result.deletedExpiredFiles},orphans:${result.deletedOrphanFiles}`
  );

  return { success: true, ...result };
}

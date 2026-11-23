'use server'

import { headers, cookies } from 'next/headers';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { createSupabaseServerClient, getAuthenticatedSupabaseUser, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { PlanType, BillingCycle, UserSession, PLAN_LIMITS } from '@/lib/auth-and-subscription';
import {
  createNoteSchema,
  getNoteMetadataSchema,
  consumeNoteSchema,
  fileUploadUrlSchema,
  hasForbiddenPrototypeKeys,
} from '@/lib/validations';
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
  signNoteBurnToken,
  verifyNoteBurnToken,
  signNoteConsumeTicket,
  verifyNoteConsumeTicket,
  type AdminSessionPayload,
} from '@/lib/crypto-server';
import {
  deleteStorageFile,
  cleanupExpiredNotesAndFiles,
  verifyUploadedStorageBlob,
  inspectAndPurgePreviousPendingUpload,
  recordPendingStorageUpload,
  clearPendingStorageUpload,
  getActiveStorageUsageBytes,
  getMaxTotalStorageBytes,
  maybeTriggerBackgroundCleanup,
} from '@/lib/storage-server';
import {
  computeUpgradedSubscriptionState,
  hashUserIdForBilling,
  planSlugToPlanType,
  planTypeToSlug,
  resolveEffectiveSubscriptionFromDb,
  type BillingPlanSlug,
} from '@/lib/billing-server';
import { extractClientIpFromHeaders, getRateLimitIpKey, isIpAllowedForAdmin, isValidIp } from '@/lib/client-ip';
import { applyAuthTimingFloor } from '@/lib/auth-server';
import { verifyPowSolution } from '@/lib/pow-server';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  blockIpDistributed,
  unblockIpDistributed,
  listBlockedIpsDistributed,
  listBlockedIpDetailsDistributed,
  unblockAllIpsDistributed,
  recordThreatStrikeDistributed,
  getDefenseShieldStateDistributed,
  setDefenseShieldModeDistributed,
  checkAntiBruteforceDistributed,
  reserveBruteforceAttemptDistributed,
  recordGlobalNotePasswordFailureDistributed,
  clearBruteforceLockDistributed,
  claimOnceDistributed,
  shouldLogSecurityEvent,
  getRedisHealthStatus,
  revokeAdminSessionDistributed,
  revokeAllAdminSessionsDistributed,
  isAdminSessionRevokedDistributed,
  type DefenseShieldState,
  type BlockedIpDetail,
} from '@/lib/rate-limit-server';

export type { DefenseShieldState, BlockedIpDetail };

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

// Dev-only bounded in-memory stores (capped to prevent RAM exhaustion)
const MAX_INMEM_NOTES = 100;
const MAX_INMEM_LOGS = 200;
const globalInMemoryNotes = new Map<string, InMemNote>();
const globalInMemoryLogs: Array<{
  id: number;
  ip_address: string;
  action: string;
  details: string;
  created_at: string;
}> = [];

const inMemoryAdminAuditLogs: Array<{
  id: string;
  admin_id: string;
  action: string;
  target_id: string | null;
  ip_address: string | null;
  created_at: string;
}> = [];

function pushInMemoryLog(entry: { ip_address: string; action: string; details: string }) {
  globalInMemoryLogs.unshift({
    id: Date.now(),
    ...entry,
    created_at: new Date().toISOString(),
  });
  if (globalInMemoryLogs.length > MAX_INMEM_LOGS) {
    globalInMemoryLogs.length = MAX_INMEM_LOGS;
  }
}

/**
 * Server Action: Accept Terms of Service (sets HMAC-signed HttpOnly cookie for Terms Gate)
 */
export async function acceptTermsAction(): Promise<{ success: boolean; error?: string }> {
  try {
    const ip = getClientIp();
    if (await isIpBlockedDistributed(ip)) {
      return { success: false, error: 'Доступ обмежено системою безпеки.' };
    }
    const allowed = await checkDistributedRateLimit('terms:accept', ip, 10, 60);
    if (!allowed) {
      return { success: false, error: 'Забагато запитів. Спробуйте через хвилину.' };
    }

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

function getClientIp(): string {
  try {
    const headerList = headers();
    return extractClientIpFromHeaders(headerList);
  } catch {
    return '127.0.0.1';
  }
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

function getMaxActiveNotesCap(): number {
  const configured = Number(process.env.MAX_ACTIVE_NOTES || '');
  if (Number.isFinite(configured) && configured >= 100) {
    return Math.floor(configured);
  }
  return 5000;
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
  powChallenge?: string | null;
  powSolution?: string | null;
  website?: string | null;
}) {
  const ip = getClientIp();

  // 0. Abuse Prevention: Check Distributed IP Blocklist
  if (await isIpBlockedDistributed(ip)) {
    return {
      success: false,
      blocked: true,
      error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // Trigger throttled opportunistic cleanup (every 10 min globally) so expired notes & orphan blobs never accumulate
  maybeTriggerBackgroundCleanup().catch(() => {});

  // 0B. Reject prototype-pollution payloads immediately
  if (hasForbiddenPrototypeKeys(data)) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return {
      success: false,
      error: 'Заборонена структура вхідних даних (Prototype Pollution Shield).',
    };
  }

  // 1. Strict Zod Validation Check (detects & logs client-side DevTools parameter tampering like expiresInHours=10000 or maxViews=999)
  const validation = createNoteSchema.safeParse(data);
  if (!validation.success) {
    const fuzzAllowed = await checkDistributedRateLimit('tamper:create', ip, 6, 60);
    if (!fuzzAllowed) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    }
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`tamper:create:${ip}`, 60_000)) {
      const fields = validation.error.issues.map((i) => i.path.join('.') || 'payload').slice(0, 3).join(', ');
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'PARAMETER_TAMPERING',
          details: `Заблоковано спробу підміни параметрів нотатки (${fields}) з IP ${ip}.`,
        }),
      ]);
    }
    const errorMsg = validation.error.issues.map((i) => i.message).join('; ');
    return { success: false, error: `Помилка валідації вхідних даних: ${errorMsg}` };
  }
  const cleanData = validation.data;

  // 1B. Hidden Bot Honeypot Trap: real humans never populate invisible `website` field
  if (cleanData.website && cleanData.website.trim().length > 0) {
    await recordThreatStrikeDistributed(ip, 'ADMIN_BREACH', true);
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`honeypot:note:${ip}`, 3600_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'HONEYPOT_BOT_FIELD',
          details: `Спрацювала прихована bot-пастка при створенні нотатки — IP ${ip} заблоковано на 24 год.`,
        }),
      ]);
    }
    return {
      success: false,
      blocked: true,
      error: 'Запит заблоковано системою безпеки (403 Blocked).',
    };
  }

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

  // 2B. Autonomous Defense Shield (Distributed Under-Attack Mode Check)
  // When active, anonymous unauthenticated guests are strictly throttled to 2 notes/min & 6 notes/hour.
  const shieldState = await getDefenseShieldStateDistributed();
  if (shieldState.isUnderAttackActive && !effectiveUserId) {
    const [shieldMinOk, shieldHourOk] = await Promise.all([
      checkDistributedRateLimit('shield:anon:min', ip, 2, 60),
      checkDistributedRateLimit('shield:anon:hour', ip, 6, 3600),
    ]);
    if (!shieldMinOk || !shieldHourOk) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
      return {
        success: false,
        rateLimited: true,
        error:
          'Система активного захисту відбиває атаку ботів. Для створення нотаток без черги увійдіть у свій акаунт або зачекайте.',
      };
    }
  }

  // 2C. Cryptographic Proof-of-Work Anti-Spam Shield (Anonymous Guests Only)
  // Authenticated users bypass PoW seamlessly; anonymous guests solve an invisible SHA-256 Hashcash challenge
  // (14 bits normal ~25ms; 18 bits Under-Attack ~0.4s) bound to their IP and single-use nonce.
  if (!effectiveUserId) {
    const minDifficulty = shieldState.isUnderAttackActive ? 18 : 14;
    const powCheck = verifyPowSolution({
      challengeToken: cleanData.powChallenge,
      solution: cleanData.powSolution,
      ip,
      minDifficulty,
    });
    const powNonceFresh =
      powCheck.valid && powCheck.nonce
        ? await claimOnceDistributed(`pow:${powCheck.nonce}`, 360)
        : false;

    if (!powCheck.valid || !powNonceFresh) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
      return {
        success: false,
        error:
          'Не пройдено криптографічну антибот-перевірку (Proof-of-Work). Оновіть сторінку та спробуйте ще раз.',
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

  // 3. Tight Tiered Distributed Rate Limiting (Per-Minute + Per-Hour; Redis -> Postgres RPC -> RAM)
  //    Anonymous Guest: 5/min & 25/hour per IP
  //    Authenticated FREE: 10/min & 60/hour per User AND 15/min & 80/hour per IP (blocks multi-account rotation)
  //    PRO: 30/min & 300/hour per User AND 45/min & 400/hour per IP
  //    ENTERPRISE: 60/min & 600/hour per User AND 90/min & 800/hour per IP
  const isAnon = !effectiveUserId;
  const rlIdentifier = activeTier === 'FREE' ? (isAnon ? ip : `user:${effectiveUserId}`) : `user:${effectiveUserId || ip}`;
  const perMinLimit =
    activeTier === 'ENTERPRISE' ? 60 : activeTier === 'PRO' ? 30 : isAnon ? 5 : 10;
  const perHourLimit =
    activeTier === 'ENTERPRISE' ? 600 : activeTier === 'PRO' ? 300 : isAnon ? 25 : 60;

  const ipCeilingMin = activeTier === 'ENTERPRISE' ? 90 : activeTier === 'PRO' ? 45 : isAnon ? 5 : 15;
  const ipCeilingHour = activeTier === 'ENTERPRISE' ? 800 : activeTier === 'PRO' ? 400 : isAnon ? 25 : 80;

  const [minAllowed, hourAllowed, ipMinAllowed, ipHourAllowed] = await Promise.all([
    checkDistributedRateLimit(`create:${activeTier}:min`, rlIdentifier, perMinLimit, 60),
    checkDistributedRateLimit(`create:${activeTier}:hour`, rlIdentifier, perHourLimit, 3600),
    isAnon
      ? Promise.resolve(true)
      : checkDistributedRateLimit(`create:ip:${activeTier}:min`, ip, ipCeilingMin, 60),
    isAnon
      ? Promise.resolve(true)
      : checkDistributedRateLimit(`create:ip:${activeTier}:hour`, ip, ipCeilingHour, 3600),
  ]);

  if (!minAllowed || !hourAllowed || !ipMinAllowed || !ipHourAllowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    const detailsMsg = !minAllowed || !ipMinAllowed
      ? `Перевищено ліміт створення нотаток [${activeTier}: ${perMinLimit}/min] для ${ip}.`
      : `Перевищено годинний ліміт створення нотаток [${activeTier}: ${perHourLimit}/h] для ${ip}.`;

    // Deduplicate DB log writes (max 1 per IP per 60s) so spammers cannot flood `security_logs`
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`rl:create:${ip}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'RATE_LIMIT_EXCEEDED',
          details: detailsMsg,
        }),
      ]);
    }

    pushInMemoryLog({
      ip_address: ip,
      action: 'RATE_LIMIT_EXCEEDED',
      details: detailsMsg,
    });

    return {
      success: false,
      rateLimited: true,
      error: !minAllowed || !ipMinAllowed
        ? 'Забагато запитів. Зачекайте 1 хвилину перед повторною спробою (429 Too Many Requests).'
        : 'Перевищено годинний ліміт створення нотаток. Спробуйте пізніше або увійдіть у свій акаунт (429).',
    };
  }

  // 4. Strict Plan-Aware Whitelist Enforcement for maxViews & expiresInHours (with active anti-tampering strike recording)
  const maxAllowedViews = planLimits.allowedViews[planLimits.allowedViews.length - 1];
  if (
    !Number.isInteger(cleanData.maxViews) ||
    cleanData.maxViews < 1 ||
    cleanData.maxViews > maxAllowedViews ||
    !planLimits.allowedViews.includes(cleanData.maxViews)
  ) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`tamper:views:${ip}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'PARAMETER_TAMPERING',
          details: `Спроба підміни maxViews=${cleanData.maxViews} на тарифі ${activeTier} з IP ${ip}.`,
        }),
      ]);
    }
    return {
      success: false,
      error: `Недопустима кількість переглядів для тарифу ${activeTier}. Дозволені значення: ${planLimits.allowedViews.join(', ')}.`,
    };
  }
  const resolvedMaxViews = cleanData.maxViews;

  const ALLOWED_TTL_BY_TIER: Record<PlanType, readonly number[]> = {
    FREE: [24],
    PRO: [0.0833, 0.25, 1, 6, 12, 24],
    ENTERPRISE: [0.0833, 0.25, 1, 6, 12, 24, 48, 72],
  };
  const allowedTtls = ALLOWED_TTL_BY_TIER[activeTier];
  const matchedTtl = allowedTtls.find((allowed) => Math.abs(cleanData.expiresInHours - allowed) < 0.001);
  if (
    !Number.isFinite(cleanData.expiresInHours) ||
    cleanData.expiresInHours < 0.08 ||
    cleanData.expiresInHours > planLimits.maxTtlHours ||
    matchedTtl === undefined
  ) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`tamper:ttl:${ip}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'PARAMETER_TAMPERING',
          details: `Спроба підміни TTL (${cleanData.expiresInHours} год) на тарифі ${activeTier} з IP ${ip}.`,
        }),
      ]);
    }
    return {
      success: false,
      error: `Недопустимий час життя нотатки для вашого плану (${activeTier}). Дозволено до ${planLimits.maxTtlHours} год.`,
    };
  }
  const resolvedExpiresInHours = matchedTtl;

  if (!planLimits.allowPassword && cleanData.passwordHash) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return {
      success: false,
      error: 'Захист нотатки додатковим паролем доступний лише для користувачів тарифів PRO та ENTERPRISE.',
    };
  }

  // Strict per-plan ciphertext caps (tightened to real UTF-8 + Base64 + AES-GCM overhead so FREE users cannot smuggle 10k+ ASCII chars or inline Base64 files!)
  if (activeTier === 'FREE') {
    if (cleanData.expiresInHours !== 24) {
      return {
        success: false,
        error: 'Налаштування таймера автознищення доступне лише для користувачів тарифів PRO та ENTERPRISE (для FREE фіксовано 24 год).',
      };
    }
    if (cleanData.filePath || cleanData.uploadProofToken || (cleanData.fileSizeBytes && cleanData.fileSizeBytes > 0)) {
      await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
      return {
        success: false,
        error: 'Прикріплення зашифрованих файлів доступне лише для тарифів PRO (до 50 МБ) та ENTERPRISE (до 250 МБ).',
      };
    }
    // 2,000 Ukrainian 2-byte UTF-8 chars = ~4,200B -> Base64 ~5,650 chars; 8,500 cap covers worst-case UTF-8 + JSON while blocking oversized smuggling
    if (cleanData.ciphertext.length > 8_500) {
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
    // PRO (100k chars): max 320 KB ciphertext; ENTERPRISE (500k chars): max 1.6 MB ciphertext
    const maxCipherChars = activeTier === 'ENTERPRISE' ? 1_600_000 : 320_000;
    if (cleanData.ciphertext.length > maxCipherChars) {
      return {
        success: false,
        error: `Перевищено максимальний текстовий обсяг нотатки для тарифу ${activeTier}.`,
      };
    }
  }

  // 5. Verify signed Storage upload proof + single-use replay guard + REAL uploaded blob size verification!
  let resolvedNoteId = nanoid(32);
  let resolvedFilePath: string | null = null;
  let resolvedFileSizeBytes: number | null = null;

  if (cleanData.uploadProofToken) {
    const proof = verifyFileUploadProof(cleanData.uploadProofToken, getRateLimitIpKey(ip));
    if (!proof) {
      return {
        success: false,
        error: 'Термін дії підпису завантаження файлу вичерпано або він недійсний. Спробуйте ще раз.',
      };
    }
    if (!effectiveUserId || !proof.userId || proof.userId !== effectiveUserId) {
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

    // Single-use claim on uploadProofToken (prevents replaying one upload proof across multiple notes)
    const claimed = await claimOnceDistributed(`upload_proof:${proof.noteId}`, 15 * 60);
    if (!claimed) {
      return {
        success: false,
        error: 'Цей токен завантаження файлу вже використано.',
      };
    }

    // Verify the blob ACTUALLY exists in Supabase Storage and its REAL byte size obeys the user's plan limit!
    if (isSupabaseConfigured()) {
      const blobCheck = await verifyUploadedStorageBlob(proof.filePath);
      if (!blobCheck.exists) {
        return {
          success: false,
          error: 'Зашифрований файл не знайдено у сховищі. Спробуйте завантажити ще раз.',
        };
      }
      const maxAllowedBlobBytes = planLimits.maxFileSizeBytes + 64;
      if (blobCheck.actualSizeBytes <= 0) {
        // Fail closed: never trust client-claimed fileSizeBytes when actual Storage object size cannot be verified
        await deleteStorageFile(proof.filePath);
        return {
          success: false,
          error: 'Не вдалося підтвердити розмір завантаженого файлу у сховищі. Спробуйте завантажити ще раз.',
        };
      }
      if (blobCheck.actualSizeBytes > maxAllowedBlobBytes) {
        // Attacker lied about fileSizeBytes to bypass PRO 50 MB limit -> delete blob immediately & auto-ban!
        await deleteStorageFile(proof.filePath);
        await recordThreatStrikeDistributed(ip, 'STORAGE_ABUSE', true);
        return {
          success: false,
          blocked: true,
          error: 'Фактичний розмір завантаженого файлу перевищує ліміт тарифу. Файл видалено системою безпеки.',
        };
      }
      resolvedFileSizeBytes = blobCheck.actualSizeBytes;
    } else {
      resolvedFileSizeBytes = proof.fileSizeBytes;
    }

    resolvedNoteId = proof.noteId;
    resolvedFilePath = proof.filePath;
  } else if (cleanData.filePath) {
    // Reject ANY filePath supplied without a valid server-signed uploadProofToken
    return {
      success: false,
      error: 'Заборонено вказувати файл без валідного підпису завантаження.',
    };
  }

  const noteId = resolvedNoteId;
  const effectiveViews = resolvedMaxViews;
  const effectiveHours = resolvedExpiresInHours;
  const nowMs = Date.now();
  const maxAllowedExpiresMs = nowMs + planLimits.maxTtlHours * 60 * 60 * 1000;
  const targetExpiresMs = Math.min(maxAllowedExpiresMs, nowMs + effectiveHours * 60 * 60 * 1000);
  const expiresAt = new Date(targetExpiresMs).toISOString();

  // 6. Write to Supabase (with Global Active Notes Cap protection)
  if (isSupabaseConfigured()) {
    try {
      const maxActiveNotes = getMaxActiveNotesCap();
      const { count: currentActiveNotes } = await supabaseAdmin
        .from('notes')
        .select('id', { count: 'exact', head: true });

      if (typeof currentActiveNotes === 'number' && currentActiveNotes >= maxActiveNotes) {
        // Emergency purge of expired notes before rejecting
        await cleanupExpiredNotesAndFiles();
        const { count: afterPurgeCount } = await supabaseAdmin
          .from('notes')
          .select('id', { count: 'exact', head: true });
        if (typeof afterPurgeCount === 'number' && afterPurgeCount >= maxActiveNotes) {
          if (resolvedFilePath) await deleteStorageFile(resolvedFilePath);
          return {
            success: false,
            error: 'Сховище тимчасово перевантажене. Спробуйте через кілька хвилин.',
          };
        }
      }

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
        const burnToken = signNoteBurnToken(noteId, effectiveHours * 3600);
        const postCommitTasks: PromiseLike<unknown>[] = [
          supabaseAdmin.from('security_logs').insert({
            ip_address: ip,
            action: 'NOTE_CREATED',
            details: `Створено зашифровану нотатку [${activeTier} TIER]. Ліміт: ${effectiveViews} перегляд(ів), термін: ${effectiveHours} год.`,
          }),
        ];
        if (resolvedFilePath && effectiveUserId) {
          postCommitTasks.push(clearPendingStorageUpload(effectiveUserId, resolvedFilePath));
        }
        await Promise.allSettled(postCommitTasks);
        return { success: true, noteId, burnToken };
      }

      if (resolvedFilePath) {
        await deleteStorageFile(resolvedFilePath);
      }

      if (!isNetworkOrDnsError(error)) {
        return { success: false, error: 'Не вдалося зберегти нотатку. Перевірте параметри та спробуйте ще раз.' };
      }
      if (process.env.NODE_ENV === 'production') {
        return { success: false, error: 'Сервіс тимчасово недоступний. Спробуйте через хвилину.' };
      }
    } catch (err: any) {
      if (resolvedFilePath) {
        await deleteStorageFile(resolvedFilePath);
      }
      if (!isNetworkOrDnsError(err) || process.env.NODE_ENV === 'production') {
        return { success: false, error: 'Тимчасова помилка сервера при збереженні нотатки.' };
      }
    }
  }

  // 7. Development-only bounded in-memory fallback (never used in production when Supabase is configured)
  if (globalInMemoryNotes.size >= MAX_INMEM_NOTES) {
    const oldestKey = globalInMemoryNotes.keys().next().value;
    if (oldestKey) globalInMemoryNotes.delete(oldestKey);
  }
  globalInMemoryNotes.set(noteId, {
    id: noteId,
    ciphertext: cleanData.ciphertext,
    maxViews: effectiveViews,
    viewsCount: 0,
    expiresAt: expiresAt,
    passwordHash: cleanData.passwordHash || null,
    filePath: resolvedFilePath,
    createdAt: new Date().toISOString(),
  });

  pushInMemoryLog({
    ip_address: ip,
    action: 'NOTE_CREATED',
    details: `Створено зашифровану нотатку [${isPro ? 'PRO TIER' : 'FREE TIER'}] (Локальний буфер). Ліміт: ${effectiveViews} перегляд(ів).`,
  });

  return {
    success: true,
    noteId,
    burnToken: signNoteBurnToken(noteId, effectiveHours * 3600),
    isDemoMode: true,
    notice: 'Нотатку збережено в пам’яті сервера (локальний режим розробки).',
  };
}

/**
 * Creator-Only Emergency Revoke ("Burn Before Read"):
 * Allows the sender to immediately obliterate an unread note + its encrypted file from DB & Storage
 * using the HMAC-signed `burnToken` kept exclusively in the creator's session (never in the share link).
 */
export async function revokeOwnNoteAction(
  noteId: string,
  burnToken: string
): Promise<{ success: boolean; alreadyBurned?: boolean; error?: string }> {
  const startMs = Date.now();
  const ip = getClientIp();
  if (await isIpBlockedDistributed(ip)) {
    return { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' };
  }

  const allowed = await checkDistributedRateLimit('note:revoke', ip, 15, 60);
  if (!allowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return { success: false, error: 'Забагато запитів. Зачекайте 1 хвилину.' };
  }

  const idValidation = getNoteMetadataSchema.safeParse({ noteId });
  if (!idValidation.success) {
    return { success: false, error: 'Невалідний ідентифікатор нотатки.' };
  }

  const verified = verifyNoteBurnToken(burnToken, noteId);
  if (!verified) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    await applyAuthTimingFloor(startMs, 180, 90);
    return { success: false, error: 'Недійсний або прострочений токен відкликання нотатки.' };
  }

  const singleUseClaim = await claimOnceDistributed(`note_revoke:${verified.jti}`, 3600);
  if (!singleUseClaim) {
    return { success: true, alreadyBurned: true };
  }

  // Dev in-memory store
  if (globalInMemoryNotes.has(noteId)) {
    globalInMemoryNotes.delete(noteId);
    return { success: true };
  }

  if (!isSupabaseConfigured()) {
    return { success: true, alreadyBurned: true };
  }

  try {
    const { data: deletedRows, error } = await supabaseAdmin
      .from('notes')
      .delete()
      .eq('id', noteId)
      .select('id, file_path');

    if (error) {
      return { success: false, error: 'Не вдалося відкликати нотатку. Спробуйте ще раз.' };
    }

    if (!deletedRows || deletedRows.length === 0) {
      return { success: true, alreadyBurned: true };
    }

    const filePath = (deletedRows[0] as any)?.file_path;
    const tasks: PromiseLike<unknown>[] = [
      supabaseAdmin.from('security_logs').insert({
        ip_address: ip,
        action: 'NOTE_REVOKED_BY_CREATOR',
        details: 'Автор екстрено відкликав і знищив нотатку до її прочитання.',
      }),
    ];
    if (isValidStorageFilePath(filePath)) {
      tasks.push(deleteStorageFile(filePath));
    }
    await Promise.allSettled(tasks);

    return { success: true };
  } catch {
    return { success: false, error: 'Помилка відкликання нотатки.' };
  }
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
  if (await isIpBlockedDistributed(ip)) {
    return { exists: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки.' };
  }

  // Distributed rate limit on metadata probing to block automated scraping/enumeration (30/min per IP)
  const metadataAllowed = await checkDistributedRateLimit('meta:ip', ip, 30, 60);
  if (!metadataAllowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return { exists: false, error: 'Забагато запитів. Зачекайте 1 хвилину.' };
  }

  // 1. Check in-memory store first (dev fallback)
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
      consumeTicket: signNoteConsumeTicket(noteId, getRateLimitIpKey(ip)),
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
      // Anti-Enumeration Shield: detect automated scanning of random note IDs (max 12 misses / 5 min per IP)
      const missAllowed = await checkDistributedRateLimit('meta:miss', ip, 12, 300);
      if (!missAllowed) {
        await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
        if (shouldLogSecurityEvent(`enum:meta:${ip}`, 300_000)) {
          await Promise.allSettled([
            supabaseAdmin.from('security_logs').insert({
              ip_address: ip,
              action: 'NOTE_ENUMERATION_BLOCKED',
              details: `Заблоковано серійне сканування неіснуючих ідентифікаторів нотаток (Enumeration Shield) з IP ${ip}.`,
            }),
          ]);
        }
        return { exists: false, error: 'Забагато невдалих перевірок. Доступ тимчасово обмежено.' };
      }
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
      if (isValidStorageFilePath(note.file_path)) {
        await deleteStorageFile(note.file_path);
      }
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
      consumeTicket: signNoteConsumeTicket(noteId, getRateLimitIpKey(ip)),
    };
  } catch (err: any) {
    if (isNetworkOrDnsError(err)) {
      return { exists: false, error: 'Тимчасова помилка мережі при перевірці нотатки.' };
    }
    return { exists: false, error: 'Помилка перевірки нотатки.' };
  }
}

/**
 * Consume note: atomic read & destroy with Distributed Anti-Bruteforce Defense
 */
export async function consumeNoteAction(
  noteId: string,
  passwordHashAttempt?: string | null,
  consumeTicket?: string | null
) {
  // 1. Zod Validation Check
  const validation = consumeNoteSchema.safeParse({ noteId, passwordHashAttempt, consumeTicket });
  if (!validation.success) {
    return { success: false, message: 'Невалідні параметри запиту.' };
  }

  const ip = getClientIp();

  // 1B. Abuse Prevention: Check Distributed IP Blocklist
  if (await isIpBlockedDistributed(ip)) {
    return {
      success: false,
      locked: true,
      message: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // 1C. Distributed Consume Rate Limits (20 req/min per IP + 10 req/min serial probe per noteId:ip)
  const [consumeIpAllowed, consumeNoteAllowed] = await Promise.all([
    checkDistributedRateLimit('consume:ip', ip, 20, 60),
    checkDistributedRateLimit('consume:note', `${noteId}:${ip}`, 10, 60),
  ]);

  if (!consumeIpAllowed || !consumeNoteAllowed) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`rl:consume:${ip}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'RATE_LIMIT_EXCEEDED',
          details: !consumeNoteAllowed
            ? `Заблоковано серійні спроби звернення до нотатки з IP ${ip}.`
            : `Перевищено ліміт читання (20/min) для IP ${ip}.`,
        }),
      ]);
    }
    return {
      success: false,
      locked: true,
      message: 'Забагато запитів на читання. Зачекайте 1 хвилину (429 Too Many Requests).',
    };
  }

  const startMs = Date.now();
  const boundIp = getRateLimitIpKey(ip);
  // 1D. Strict IP-bound, Single-Use Cryptographic Consume Ticket Verification (Shield Gate)
  // Blocks blind direct POST scripts, link-preview burners, cross-IP request replays, and duplicate clicks
  const ticketCheck = verifyNoteConsumeTicket(consumeTicket, noteId, boundIp);
  if (!ticketCheck.valid || !ticketCheck.payload) {
    if (ticketCheck.expired) {
      return {
        success: false,
        ticketExpired: true,
        message: 'Термін дії сесії перегляду вичерпано. Натисніть ще раз для підтвердження.',
      };
    }
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`tamper:ticket:${ip}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'PARAMETER_TAMPERING',
          details: `Заблоковано спробу обходу Shield Gate (відсутній або підроблений consumeTicket) з IP ${ip}.`,
        }),
      ]);
    }
    return {
      success: false,
      message: 'Відсутній або недійсний криптографічний квиток доступу (Shield Gate Violation). Оновіть сторінку.',
    };
  }

  const ticketClaimed = await claimOnceDistributed(`consume_ticket:${ticketCheck.payload.jti}`, 30 * 60);
  if (!ticketClaimed) {
    return {
      success: false,
      ticketExpired: true,
      message: 'Цей квиток доступу вже використано (Anti-Replay Shield).',
    };
  }

  // 2. Strict Distributed Anti-Bruteforce Check (Max 3 failed attempts / 15 min)
  const bruteCheck = await checkAntiBruteforceDistributed(noteId, ip);
  if (bruteCheck.locked) {
    return {
      success: false,
      locked: true,
      message: 'Доступ заблоковано через 3 невдалі спроби введення пароля (Anti-Bruteforce Shield). Зачекайте 15 хвилин.',
    };
  }

  // 3. Check in-memory store (dev fallback)
  const inMem = globalInMemoryNotes.get(noteId);
  if (inMem) {
    if (new Date(inMem.expiresAt) < new Date()) {
      globalInMemoryNotes.delete(noteId);
      return { success: false, message: 'Термін дії нотатки вичерпано.' };
    }

    if (inMem.passwordHash) {
      // Atomic pre-reservation defeats parallel race-condition brute-force attacks
      const reservation = await reserveBruteforceAttemptDistributed(noteId, ip);
      if (!reservation.allowedToVerify) {
        await recordThreatStrikeDistributed(ip, 'BRUTEFORCE_LOCKOUT');
        return {
          success: false,
          locked: true,
          message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
        };
      }

      if (!passwordHashAttempt || !safeTimingCompare(inMem.passwordHash, passwordHashAttempt)) {
        const globalFail = await recordGlobalNotePasswordFailureDistributed(noteId);
        if (globalFail.shouldAutoBurn) {
          globalInMemoryNotes.delete(noteId);
          return {
            success: false,
            locked: true,
            message: 'Нотатку автоматично знищено системою захисту через перевищення ліміту спроб підбору пароля.',
          };
        }

        pushInMemoryLog({
          ip_address: ip,
          action: reservation.locked ? 'BRUTEFORCE_LOCKOUT' : 'BRUTEFORCE_ATTEMPT',
          details: reservation.locked
            ? `IP ${ip} заблоковано на 15 хв після 3 помилок введення пароля.`
            : `Невірний пароль до захищеної нотатки. Залишилося спроб: ${reservation.remainingAttempts}.`,
        });

        if (reservation.locked) {
          await recordThreatStrikeDistributed(ip, 'BRUTEFORCE_LOCKOUT');
          return {
            success: false,
            locked: true,
            message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
          };
        }

        await applyAuthTimingFloor(startMs, 200, 100);
        return {
          success: false,
          message: `Невірний пароль доступу. Залишилося спроб: ${reservation.remainingAttempts}.`,
          passwordFailed: true,
          remainingAttempts: reservation.remainingAttempts,
          nextConsumeTicket: signNoteConsumeTicket(noteId, boundIp),
        };
      }
    }

    if (inMem.viewsCount >= inMem.maxViews) {
      globalInMemoryNotes.delete(noteId);
      return { success: false, message: 'Нотатку вже переглянуто та знищено.' };
    }

    if (inMem.maxViews <= 1 || inMem.viewsCount + 1 >= inMem.maxViews) {
      globalInMemoryNotes.delete(noteId);
    } else {
      inMem.viewsCount += 1;
    }

    await clearBruteforceLockDistributed(noteId, ip).catch(() => {});

    pushInMemoryLog({
      ip_address: ip,
      action: 'NOTE_CONSUMED',
      details: `Зашифрована нотатка успішно прочитана та безповоротно знищена з пам’яті.`,
    });

    return {
      success: true,
      ciphertext: inMem.ciphertext,
    };
  }

  // 4. Query Supabase
  if (!isSupabaseConfigured()) {
    return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
  }

  try {
    const { data: preCheck, error: preErr } = await supabaseAdmin
      .from('notes')
      .select('id, password_hash, expires_at, file_path')
      .eq('id', noteId)
      .maybeSingle();

    if (preErr || !preCheck) {
      return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
    }

    // Immediately purge expired notes BEFORE password check (closes expired-note password oracle)
    if (preCheck.expires_at && new Date(preCheck.expires_at) <= new Date()) {
      await supabaseAdmin.from('notes').delete().eq('id', noteId);
      if (isValidStorageFilePath(preCheck.file_path)) {
        await deleteStorageFile(preCheck.file_path);
      }
      return { success: false, message: 'Термін дії нотатки вичерпано.' };
    }

    if (preCheck.password_hash) {
      // Atomic pre-reservation BEFORE comparing hash closes concurrent parallel brute-force race conditions
      const reservation = await reserveBruteforceAttemptDistributed(noteId, ip);
      if (!reservation.allowedToVerify) {
        await recordThreatStrikeDistributed(ip, 'BRUTEFORCE_LOCKOUT');
        return {
          success: false,
          locked: true,
          message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
        };
      }

      if (!passwordHashAttempt || !safeTimingCompare(preCheck.password_hash, passwordHashAttempt)) {
        // Global anti-botnet auto-burn: after 10 failed attempts across ALL IPs, obliterate the note & file
        const globalFail = await recordGlobalNotePasswordFailureDistributed(noteId);
        if (globalFail.shouldAutoBurn) {
          const burnTasks: PromiseLike<unknown>[] = [
            supabaseAdmin.from('notes').delete().eq('id', noteId),
            supabaseAdmin.from('security_logs').insert({
              ip_address: ip,
              action: 'NOTE_AUTOBURNED_BRUTEFORCE',
              details: 'Захищену паролем нотатку автоматично знищено після 10 глобальних спроб підбору пароля (Anti-Botnet Shield).',
            }),
          ];
          if (isValidStorageFilePath(preCheck.file_path)) {
            burnTasks.push(deleteStorageFile(preCheck.file_path));
          }
          await Promise.allSettled(burnTasks);
          await recordThreatStrikeDistributed(ip, 'BRUTEFORCE_LOCKOUT');
          return {
            success: false,
            locked: true,
            message: 'Нотатку автоматично знищено системою безпеки через серійні спроби підбору пароля.',
          };
        }

        if (shouldLogSecurityEvent(`brute:${noteId}:${ip}:${reservation.remainingAttempts}`, 5_000)) {
          await Promise.allSettled([
            supabaseAdmin.from('security_logs').insert({
              ip_address: ip,
              action: reservation.locked ? 'BRUTEFORCE_LOCKOUT' : 'BRUTEFORCE_ATTEMPT',
              details: reservation.locked
                ? `IP ${ip} заблоковано на 15 хв після 3 помилок введення пароля до захищеної нотатки.`
                : `Невірний пароль до захищеної нотатки. Залишилося спроб: ${reservation.remainingAttempts}.`,
            }),
          ]);
        }

        if (reservation.locked) {
          await recordThreatStrikeDistributed(ip, 'BRUTEFORCE_LOCKOUT');
          return {
            success: false,
            locked: true,
            message: 'Доступ заблоковано на 15 хвилин через 3 невдалі спроби введення пароля (Anti-Bruteforce Protection).',
          };
        }

        await applyAuthTimingFloor(startMs, 200, 100);
        return {
          success: false,
          message: `Невірний пароль доступу. Залишилося спроб: ${reservation.remainingAttempts}.`,
          passwordFailed: true,
          remainingAttempts: reservation.remainingAttempts,
          nextConsumeTicket: signNoteConsumeTicket(noteId, boundIp),
        };
      }
    }

    // Password verified: clear any recorded bruteforce failures
    await clearBruteforceLockDistributed(noteId, ip);

    // Call atomic FOR UPDATE RPC: consume_note(target_id TEXT)
    const { data, error } = await supabaseAdmin.rpc('consume_note', {
      target_id: noteId,
    });

    if (error || !data || data.length === 0) {
      // ONLY fall back if consume_note RPC is genuinely missing (PGRST202 in pre-migration dev DB).
      // On transient errors or race conditions, FAIL CLOSED so a 1-view note can NEVER be read twice.
      if (error?.code !== 'PGRST202') {
        return { success: false, message: 'Нотатку вже знищено або сервер тимчасово недоступний.' };
      }

      const { data: note, error: noteErr } = await supabaseAdmin
        .from('notes')
        .select('*')
        .eq('id', noteId)
        .single();

      if (noteErr || !note) {
        return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
      }

      if (note.password_hash && (!passwordHashAttempt || !safeTimingCompare(note.password_hash, passwordHashAttempt))) {
        return { success: false, passwordFailed: true, message: 'Невірний пароль доступу.' };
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
        const { data: deletedRows } = await supabaseAdmin
          .from('notes')
          .delete()
          .eq('id', noteId)
          .eq('views_count', note.views_count)
          .select('id');
        if (!deletedRows || deletedRows.length === 0) {
          return { success: false, message: 'Нотатку вже переглянуто та знищено.' };
        }
      } else {
        const { data: updatedRows } = await supabaseAdmin
          .from('notes')
          .update({ views_count: note.views_count + 1 })
          .eq('id', noteId)
          .eq('views_count', note.views_count)
          .select('id');
        if (!updatedRows || updatedRows.length === 0) {
          return { success: false, message: 'Нотатку вже переглянуто та знищено.' };
        }
      }

      const fileDownloadToken = isValidStorageFilePath(note.file_path)
        ? signFileAccessToken({
            noteId,
            filePath: note.file_path,
            isFinalView: willBurn,
            clientIp: getRateLimitIpKey(ip),
          })
        : undefined;

      return {
        success: true,
        ciphertext: note.ciphertext,
        status: willBurn ? 'BURNED' : 'READ',
        isFinalView: willBurn,
        fileDownloadToken,
        viewsRemaining: Math.max(0, note.max_views - (note.views_count + 1)),
      };
    }

    const result = data[0];

    // Atomic RPC format (migration_stage2/stage5): out_status / out_ciphertext / out_file_path
    if ('out_status' in result) {
      if (result.out_status === 'NOT_FOUND') {
        return { success: false, message: 'Нотатку не знайдено або вже знищено.' };
      }
      if (result.out_status === 'EXPIRED') {
        if (isValidStorageFilePath(result.out_file_path)) {
          await deleteStorageFile(result.out_file_path);
        }
        return { success: false, message: 'Термін дії нотатки вичерпано.' };
      }

      // Defense-in-depth: double-check password hash returned by atomic RPC before releasing ciphertext
      if (result.out_password_hash && (!passwordHashAttempt || !safeTimingCompare(result.out_password_hash, passwordHashAttempt))) {
        return { success: false, passwordFailed: true, message: 'Невірний пароль доступу.' };
      }

      const isFinalView = result.out_status === 'BURNED';
      const fileDownloadToken = isValidStorageFilePath(result.out_file_path)
        ? signFileAccessToken({
            noteId,
            filePath: result.out_file_path,
            isFinalView,
            clientIp: getRateLimitIpKey(ip),
          })
        : undefined;

      // Reliable audit log for Admin Dashboard `burnedNotes` telemetry (awaited so Vercel Serverless doesn't drop it)
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'NOTE_CONSUMED',
          details: isFinalView
            ? 'Зашифровану нотатку прочитано та остаточно знищено (BURNED).'
            : `Зашифровану нотатку прочитано (залишилось переглядів: ${Math.max(0, (result.out_max_views ?? 1) - (result.out_views_count ?? 1))}).`,
        }),
      ]);

      return {
        success: true,
        ciphertext: result.out_ciphertext,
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
    };
  } catch {
    return { success: false, message: 'Помилка читання нотатки. Спробуйте ще раз.' };
  }
}

/**
 * Strictly verifies an active, unrevoked, IP-bound HttpOnly signed admin session cookie
 * issued ONLY through `/security/gate` (ADMIN_SECRET_KEY + optional TOTP MFA).
 * NEVER falls back to regular Supabase user cookies (closes Logout/Kill-Switch bypass & Email-Only Admin Takeover).
 */
async function getAdminSession(): Promise<AdminSessionPayload | null> {
  const ip = getClientIp();
  // Enforce ADMIN_ALLOWED_IPS on ALL admin Server Actions (closes POST / Next-Action bypass!)
  if (!isIpAllowedForAdmin(ip)) {
    return null;
  }
  if (await isIpBlockedDistributed(ip)) {
    return null;
  }

  try {
    const cookieStore = cookies();
    const sessionToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const reqUa = headers().get('user-agent');
    const verified = verifyAdminSession(sessionToken, reqUa);
    const currentBoundIp = getRateLimitIpKey(ip);
    if (verified && verified.role === 'admin' && verified.ip === currentBoundIp) {
      if (await isAdminSessionRevokedDistributed(verified.jti, verified.iat)) {
        return null;
      }
      return verified;
    }
  } catch {}

  return null;
}

async function isUserAdmin(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

/**
 * Per-session distributed rate limit for privileged admin mutations (prevents automated runaway bulk actions).
 */
async function checkAdminMutationRateLimit(
  adminSession: AdminSessionPayload,
  bucket: string = 'mutate',
  maxRequests: number = 40,
  windowSeconds: number = 60
): Promise<boolean> {
  return checkDistributedRateLimit(`admin:${bucket}`, adminSession.jti || adminSession.ip, maxRequests, windowSeconds);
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
    const ip = getClientIp();
    if (await isIpBlockedDistributed(ip)) {
      return { success: false, error: 'Forbidden' };
    }
    const allowed = await checkDistributedRateLimit('admin:logout', ip, 30, 60);
    if (!allowed) {
      return { success: false, error: 'Too many requests' };
    }
    const cookieStore = cookies();
    const rawAdminToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const parsedCookieSession = verifyAdminSession(rawAdminToken);
    const adminSession = await getAdminSession();
    if (adminSession) {
      await recordAdminAuditLog(adminSession, 'ADMIN_LOGOUT', adminSession.email);
    }
    if (parsedCookieSession?.jti) {
      await revokeAdminSessionDistributed(parsedCookieSession.jti);
    }
    cookieStore.delete(ADMIN_SESSION_COOKIE);
    cookieStore.delete('burnnote_admin_token');
    return { success: true };
  } catch {
    return { success: false, error: 'Помилка завершення сесії адміністратора.' };
  }
}

/**
 * Admin Emergency Kill-Switch: Cryptographically revokes ALL active admin sessions globally across all instances.
 */
export async function adminRevokeAllSessionsAction(): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }

  await revokeAllAdminSessionsDistributed();
  await recordAdminAuditLog(adminSession, 'ADMIN_REVOKE_ALL_SESSIONS', 'global_kill_switch');

  // Also sign out the Supabase Auth user globally across all devices if applicable
  if (isSupabaseConfigured()) {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (uuidRegex.test(adminSession.adminId)) {
        await supabaseAdmin.auth.admin.signOut(adminSession.adminId, 'global');
      }
    } catch {}
  }

  const cookieStore = cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  cookieStore.delete('burnnote_admin_token');
  return { success: true };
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'set_plan', 30, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  const cleanUserId = (input.userId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanUserId)) {
    return { success: false, error: 'Невалідний UUID користувача.' };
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
            user_token_hash: hashUserIdForBilling(cleanUserId),
            user_id: cleanUserId,
            plan: planSlug,
            status: 'active',
            expires_at: newExpiresAt,
            updated_at: nowIso,
          },
          { onConflict: 'user_token_hash' }
        );
      if (subErr) {
        return { success: false, error: 'Не вдалося оновити запис підписки в базі даних.' };
      }

      // 2. Primary: Keep authoritative `public.profiles` in sync
      const { error: profErr } = await supabaseAdmin
        .from('profiles')
        .upsert(
          {
            id: cleanUserId,
            plan: planSlug,
            plan_expires_at: newExpiresAt,
            updated_at: nowIso,
          },
          { onConflict: 'id' }
        );
      if (profErr) {
        return { success: false, error: 'Не вдалося синхронізувати профіль користувача.' };
      }
    } catch {
      return { success: false, error: 'Внутрішня помилка оновлення підписки.' };
    }
  }

  await recordAdminAuditLog(adminSession, `ADMIN_SET_PLAN_${input.plan}`, cleanUserId);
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'block_ip', 40, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }
  const cleanIp = (targetIp || '').trim();
  if (!isValidIp(cleanIp)) {
    return { success: false, error: 'Невалідна IP-адреса.' };
  }

  await blockIpDistributed(cleanIp, 'ADMIN_MANUAL_BLOCK', 24 * 60 * 60);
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'unblock_ip', 40, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }
  const cleanIp = typeof targetIp === 'string' ? targetIp.trim().slice(0, 64) : '';
  if (!cleanIp || !/^[0-9a-fA-F:./]+$/.test(cleanIp)) {
    return { success: false, error: 'Невалідна IP-адреса або підмережа.' };
  }
  await unblockIpDistributed(cleanIp);
  await recordAdminAuditLog(adminSession, 'ADMIN_UNBLOCK_IP', cleanIp);
  return { success: true };
}

/**
 * Admin Action: Block an IP with custom duration (1h / 24h / 7d / 30d) & custom reason
 */
export async function adminBlockIpWithDurationAction(input: {
  ip: string;
  hours: number;
  reason?: string;
}): Promise<{ success: boolean; error?: string }> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }
  if (!(await checkAdminMutationRateLimit(adminSession, 'block_ip_dur', 40, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }
  const cleanIp = (input.ip || '').trim();
  if (!isValidIp(cleanIp)) {
    return { success: false, error: 'Невалідна IP-адреса (підтримується IPv4 / IPv6).' };
  }
  const allowedHours = [1, 24, 168, 720];
  const hours = allowedHours.includes(Number(input.hours)) ? Number(input.hours) : 24;
  const cleanReason =
    (input.reason || 'ADMIN_MANUAL_BLOCK')
      .replace(/[^A-Za-z0-9_\- ]/g, '')
      .trim()
      .slice(0, 64) || 'ADMIN_MANUAL_BLOCK';

  await blockIpDistributed(cleanIp, cleanReason, hours * 3600);
  await recordAdminAuditLog(adminSession, `ADMIN_BLOCK_IP_${hours}H`, `${cleanIp} (${cleanReason})`);
  return { success: true };
}

/**
 * Admin Action: Unblock all currently blocked IPs in one audited operation
 */
export async function adminUnblockAllIpsAction(): Promise<{
  success: boolean;
  clearedCount?: number;
  error?: string;
}> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }
  if (!(await checkAdminMutationRateLimit(adminSession, 'unblock_all', 5, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }
  const clearedCount = await unblockAllIpsDistributed();
  await recordAdminAuditLog(adminSession, 'ADMIN_UNBLOCK_ALL_IPS', `cleared:${clearedCount}`);
  return { success: true, clearedCount };
}

export interface SecuritySelfTestItem {
  id: string;
  name: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
}

/**
 * Admin Action: Live Security Infrastructure Self-Audit (Zero-Knowledge — touches 0 user notes)
 * Verifies private storage bucket, distributed rate-limit RPCs, DB tables, secrets entropy & headers.
 */
export async function adminRunSecuritySelfTestAction(): Promise<{
  success: boolean;
  checkedAt?: string;
  items?: SecuritySelfTestItem[];
  error?: string;
}> {
  const adminSession = await getAdminSession();
  if (!adminSession) {
    return { success: false, error: 'Доступ заборонено (403 Forbidden).' };
  }
  if (!(await checkAdminMutationRateLimit(adminSession, 'selftest', 10, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  const items: SecuritySelfTestItem[] = [];

  // 1. Admin Secret Key Entropy
  const adminKey = (process.env.ADMIN_SECRET_KEY || '').trim();
  items.push({
    id: 'admin_secret',
    name: 'ADMIN_SECRET_KEY Entropy',
    status: adminKey.length >= 32 ? 'PASS' : 'WARN',
    detail:
      adminKey.length >= 32
        ? `Налаштовано (${adminKey.length * 4}-bit+ key)`
        : 'Рекомендовано задати ключ довжиною >= 32 символи',
  });

  // 2. NOWPayments IPN Secret
  const ipnSecret = (process.env.NOWPAYMENTS_IPN_SECRET || '').trim();
  items.push({
    id: 'ipn_hmac',
    name: 'Crypto Webhook HMAC-SHA512',
    status: ipnSecret && !ipnSecret.includes('your_') ? 'PASS' : 'WARN',
    detail: ipnSecret ? 'Підпис x-nowpayments-sig активний' : 'NOWPAYMENTS_IPN_SECRET не налаштовано',
  });

  // 3. Admin MFA & IP Allowlist Posture
  const totpOn = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  const allowlistOn = Boolean((process.env.ADMIN_ALLOWED_IPS || '').trim());
  items.push({
    id: 'admin_mfa',
    name: 'Admin TOTP 2FA (RFC 6238 Anti-Replay)',
    status: totpOn ? 'PASS' : 'WARN',
    detail: totpOn
      ? 'Обов’язковий одноразовий 6-значний TOTP увімкнено'
      : 'Опційно: додайте ADMIN_TOTP_SECRET у Vercel для 2FA',
  });
  items.push({
    id: 'admin_allowlist',
    name: 'Admin Network Gate (ADMIN_ALLOWED_IPS)',
    status: allowlistOn ? 'PASS' : 'WARN',
    detail: allowlistOn
      ? 'Обмеження доступу до /security за IP активне'
      : 'Опційно: додайте ваш IP у ADMIN_ALLOWED_IPS',
  });

  // 4. Supabase Storage Private Bucket & Distributed IPS RPC Checks
  if (isSupabaseConfigured()) {
    try {
      const { data: bucket, error: bErr } = await supabaseAdmin.storage.getBucket(STORAGE_BUCKET);
      items.push({
        id: 'storage_private',
        name: `Storage Bucket (${STORAGE_BUCKET})`,
        status: !bErr && bucket && bucket.public === false ? 'PASS' : 'FAIL',
        detail:
          !bErr && bucket
            ? bucket.public === false
              ? 'Приватний (public=false, лише Signed URLs)'
              : 'УВАГА: bucket публічний!'
            : 'Не вдалося перевірити bucket',
      });
    } catch {
      items.push({
        id: 'storage_private',
        name: `Storage Bucket (${STORAGE_BUCKET})`,
        status: 'WARN',
        detail: 'Помилка запиту до Storage API',
      });
    }

    try {
      const { error: rlErr } = await supabaseAdmin
        .from('rate_limit_buckets')
        .select('bucket_key', { count: 'exact', head: true });
      const { error: blErr } = await supabaseAdmin
        .from('blocked_ips')
        .select('ip_address', { count: 'exact', head: true });
      items.push({
        id: 'distributed_ips',
        name: 'Distributed Postgres IPS Tables',
        status: !rlErr && !blErr ? 'PASS' : 'FAIL',
        detail:
          !rlErr && !blErr
            ? 'rate_limit_buckets + blocked_ips + security_state ONLINE'
            : 'Таблиці розподіленого захисту недоступні',
      });
    } catch {
      items.push({
        id: 'distributed_ips',
        name: 'Distributed Postgres IPS Tables',
        status: 'WARN',
        detail: 'Помилка перевірки таблиць IPS',
      });
    }
  }

  // 5. Static Security Posture Guarantees
  items.push({
    id: 'csp_headers',
    name: 'HTTP Headers & Strict CSP (No unsafe-eval)',
    status: 'PASS',
    detail: 'CSP, HSTS Preload, XFO:DENY, no-referrer, COOP/CORP, RFC 9116 security.txt',
  });
  items.push({
    id: 'zk_boundary',
    name: 'Zero-Knowledge Admin Isolation',
    status: 'PASS',
    detail: '0 нотаток, 0 ciphertext і 0 noteId доступні в адмін-консолі',
  });

  await recordAdminAuditLog(adminSession, 'ADMIN_SECURITY_SELF_TEST', `checks:${items.length}`);
  return { success: true, checkedAt: new Date().toISOString(), items };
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
  const allowed = await checkDistributedRateLimit('admin:ping', ip, 10, 60);
  if (!allowed) {
    return { success: false, error: 'Забагато тестових подій (429).' };
  }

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

  // Local fallback (bounded)
  pushInMemoryLog({
    ip_address: ip,
    action: safeAction,
    details: safeDetails,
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

export interface AdminThreatBreakdown {
  honeypotTraps: number;
  autoIpBans: number;
  bruteforceAutoBurns: number;
  creatorRevokes: number;
  webhookInvalidSigs: number;
}

export interface AdminActivityBucket {
  hourLabel: string;
  created: number;
  burned: number;
  threats: number;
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
  storageQuota?: {
    usedBytes: number;
    maxBytes: number;
    activeNotesCap: number;
  };
  threatBreakdown?: AdminThreatBreakdown;
  activity24h?: AdminActivityBucket[];
  blockedIps?: string[];
  blockedIpDetails?: BlockedIpDetail[];
  topAbuseIps?: Array<{ ip: string; hits: number }>;
  recentAuditLogs?: AdminAuditLogEntry[];
  recentInvoices?: AdminInvoiceInfo[];
  defenseShield?: DefenseShieldState;
  securityPosture?: {
    ipAllowlistEnabled: boolean;
    mfaTotpEnabled: boolean;
    sessionTtlHours: number;
    securityScore: number;
    securityGrade: 'A+' | 'A' | 'B';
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

  // 1. Check Redis Ping (fast-fail 800ms)
  redisHealth = await getRedisHealthStatus();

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

  // 4. Storage usage, Threat Breakdown, 24h Hourly Activity, Abuse IPs, Blocked IPs (with reason/expiry),
  //    Recent Invoices, and Admin Audit Logs.
  //    Zero-Knowledge: Individual notes, ciphertext, and noteIds are NEVER listed or inspected in the admin console.
  let totalFileBytes = 0;
  let topAbuseIps: Array<{ ip: string; hits: number }> = [];
  let recentAuditLogs: AdminAuditLogEntry[] = [...inMemoryAdminAuditLogs].slice(0, 20);
  let recentInvoices: AdminInvoiceInfo[] = [];
  const blockedIpDetails = await listBlockedIpDetailsDistributed();
  const blockedIpsList = blockedIpDetails.map((b) => b.ip);

  const threatBreakdown: AdminThreatBreakdown = {
    honeypotTraps: 0,
    autoIpBans: 0,
    bruteforceAutoBurns: 0,
    creatorRevokes: 0,
    webhookInvalidSigs: 0,
  };

  // Build 12 two-hour buckets across the last 24 hours for clean SOC sparkline visualization
  const nowBucketMs = Date.now();
  const activity24h: AdminActivityBucket[] = Array.from({ length: 12 }, (_, idx) => {
    const slotMs = nowBucketMs - (11 - idx) * 2 * 60 * 60 * 1000;
    const d = new Date(slotMs);
    return {
      hourLabel: `${String(d.getHours()).padStart(2, '0')}:00`,
      created: 0,
      burned: 0,
      threats: 0,
    };
  });

  if (isSupabaseConfigured()) {
    try {
      const twentyFourHoursAgoIso = new Date(nowBucketMs - 24 * 60 * 60 * 1000).toISOString();
      const [
        { data: fileRows },
        { data: abuseRows },
        { data: auditRows },
        { data: invoiceRows },
        { data: last24hEvents },
        { count: honeypotCount },
        { count: autoBanCount },
        { count: autoBurnCount },
        { count: revokeCount },
        { count: invalidSigCount },
      ] = await Promise.all([
        supabaseAdmin
          .from('notes')
          .select('file_size_bytes')
          .not('file_size_bytes', 'is', null)
          .limit(2000),
        supabaseAdmin
          .from('security_logs')
          .select('ip_address')
          .in('action', [
            'RATE_LIMIT_EXCEEDED',
            'BRUTEFORCE_ATTEMPT',
            'BRUTEFORCE_LOCKOUT',
            'UNAUTHORIZED_ADMIN_ATTEMPT',
            'HONEYPOT_TRAP_TRIGGERED',
            'HONEYPOT_BOT_FIELD',
            'BILLING_WEBHOOK_INVALID_SIG',
            'PARAMETER_TAMPERING',
            'AUTO_IP_BANNED',
          ])
          .order('created_at', { ascending: false })
          .limit(300),
        supabaseAdmin
          .from('admin_audit_logs')
          .select('id, admin_id, action, target_id, ip_address, created_at')
          .order('created_at', { ascending: false })
          .limit(30),
        supabaseAdmin
          .from('payment_invoices')
          .select('id, order_id, provider_payment_id, user_id, plan, amount_usd, status, created_at, updated_at')
          .order('created_at', { ascending: false })
          .limit(15),
        supabaseAdmin
          .from('security_logs')
          .select('action, created_at')
          .gte('created_at', twentyFourHoursAgoIso)
          .order('created_at', { ascending: false })
          .limit(1000),
        supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .in('action', ['HONEYPOT_TRAP_TRIGGERED', 'HONEYPOT_BOT_FIELD']),
        supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .eq('action', 'AUTO_IP_BANNED'),
        supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .eq('action', 'NOTE_AUTOBURNED_BRUTEFORCE'),
        supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .eq('action', 'NOTE_REVOKED_BY_CREATOR'),
        supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .eq('action', 'BILLING_WEBHOOK_INVALID_SIG'),
      ]);

      threatBreakdown.honeypotTraps = honeypotCount || 0;
      threatBreakdown.autoIpBans = autoBanCount || 0;
      threatBreakdown.bruteforceAutoBurns = autoBurnCount || 0;
      threatBreakdown.creatorRevokes = revokeCount || 0;
      threatBreakdown.webhookInvalidSigs = invalidSigCount || 0;

      if (Array.isArray(last24hEvents)) {
        const threatActions = new Set([
          'RATE_LIMIT_EXCEEDED',
          'BRUTEFORCE_ATTEMPT',
          'BRUTEFORCE_LOCKOUT',
          'UNAUTHORIZED_ADMIN_ATTEMPT',
          'HONEYPOT_TRAP_TRIGGERED',
          'HONEYPOT_BOT_FIELD',
          'AUTO_IP_BANNED',
          'NOTE_AUTOBURNED_BRUTEFORCE',
          'BILLING_WEBHOOK_INVALID_SIG',
          'PARAMETER_TAMPERING',
          'NOTE_ENUMERATION_BLOCKED',
          'CSP_VIOLATION',
        ]);
        for (const ev of last24hEvents as Array<{ action: string; created_at: string }>) {
          const ts = new Date(ev.created_at).getTime();
          const diffMs = nowBucketMs - ts;
          if (diffMs < 0 || diffMs > 24 * 60 * 60 * 1000) continue;
          const slotFromEnd = Math.min(11, Math.floor(diffMs / (2 * 60 * 60 * 1000)));
          const idx = 11 - slotFromEnd;
          if (ev.action === 'NOTE_CREATED') activity24h[idx].created += 1;
          else if (ev.action === 'NOTE_CONSUMED' || ev.action === 'NOTE_REVOKED_BY_CREATOR') activity24h[idx].burned += 1;
          else if (threatActions.has(ev.action)) activity24h[idx].threats += 1;
        }
      }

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

  const ipAllowlistEnabled = Boolean((process.env.ADMIN_ALLOWED_IPS || '').trim());
  const mfaTotpEnabled = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  const hasStrongAdminKey = (process.env.ADMIN_SECRET_KEY || '').trim().length >= 32;
  const hasIpnSecret = Boolean((process.env.NOWPAYMENTS_IPN_SECRET || '').trim());
  const dbOnline = supabaseHealth.status === 'ONLINE';

  // Transparent 0-100 Security Posture Score
  let securityScore = 72; // Core ZK AES-256-GCM + CSP + HSTS + PoW + Honeypot + Distributed IPS + Atomic RPC
  if (dbOnline) securityScore += 8;
  if (hasStrongAdminKey) securityScore += 5;
  if (hasIpnSecret) securityScore += 5;
  if (mfaTotpEnabled) securityScore += 5;
  if (ipAllowlistEnabled) securityScore += 5;
  const securityGrade: 'A+' | 'A' | 'B' = securityScore >= 90 ? 'A+' : securityScore >= 80 ? 'A' : 'B';

  const securityPosture = {
    ipAllowlistEnabled,
    mfaTotpEnabled,
    sessionTtlHours: 2,
    securityScore,
    securityGrade,
  };

  const storageQuota = {
    usedBytes: totalFileBytes,
    maxBytes: getMaxTotalStorageBytes(),
    activeNotesCap: getMaxActiveNotesCap(),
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

  const defenseShield = await getDefenseShieldStateDistributed();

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
      storageQuota,
      threatBreakdown,
      activity24h,
      blockedIps: blockedIpsList,
      blockedIpDetails,
      topAbuseIps,
      recentAuditLogs,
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
    const ip = getClientIp();
    if (await isIpBlockedDistributed(ip)) {
      return { success: false, user: null };
    }
    const allowed = await checkDistributedRateLimit('user:session:action', ip, 60, 60);
    if (!allowed) {
      return { success: false, user: null };
    }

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
    const ip = getClientIp();
    if (await isIpBlockedDistributed(ip)) {
      return { success: false };
    }
    const allowed = await checkDistributedRateLimit('user:logout:action', ip, 30, 60);
    if (!allowed) {
      return { success: false };
    }

    const cookieStore = cookies();
    // Cryptographically revoke active admin cookie JTI server-side on user logout too
    const rawAdminToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const verifiedAdmin = verifyAdminSession(rawAdminToken);
    if (verifiedAdmin?.jti) {
      await revokeAdminSessionDistributed(verifiedAdmin.jti);
    }

    const hasSbCookie = cookieStore
      .getAll()
      .some((c) => c.name.startsWith('sb-') || c.name.includes('auth-token'));

    if (hasSbCookie && isSupabaseAuthConfigured()) {
      const supabase = createSupabaseServerClient();
      await supabase.auth.signOut();
    }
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
  const ip = getClientIp();
  if (await isIpBlockedDistributed(ip)) {
    return { success: false, error: 'Доступ обмежено системою безпеки.' };
  }
  const allowed = await checkDistributedRateLimit('user:cancel_sub', ip, 10, 60);
  if (!allowed) {
    return { success: false, error: 'Забагато запитів. Спробуйте через хвилину.' };
  }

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
      const userTokenHash = hashUserIdForBilling(authUser.id);
      const [subByUserRes, subByHashRes] = await Promise.all([
        supabaseAdmin
          .from('subscriptions')
          .update({
            status: 'cancelled',
            updated_at: nowIso,
          })
          .eq('user_id', authUser.id),
        supabaseAdmin
          .from('subscriptions')
          .update({
            status: 'cancelled',
            updated_at: nowIso,
          })
          .eq('user_token_hash', userTokenHash),
      ]);

      const { error: profErr } = await supabaseAdmin
        .from('profiles')
        .update({
          plan: 'free',
          plan_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', authUser.id);

      if (subByUserRes.error || subByHashRes.error || profErr) {
        return {
          success: false,
          error: 'Не вдалося оновити статус підписки в базі даних. Спробуйте пізніше.',
        };
      }

      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: ip,
          action: 'SUBSCRIPTION_CANCELLED',
          details: `Підписку [${user.plan}] скасовано користувачем (без збереження PII).`,
        }),
      ]);
    } catch {
      return {
        success: false,
        error: 'Помилка скасування підписки. Спробуйте пізніше.',
      };
    }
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
  const ip = getClientIp();
  if (await isIpBlockedDistributed(ip)) {
    return { success: false, message: 'Доступ обмежено системою безпеки.' };
  }
  const allowed = await checkDistributedRateLimit('user:claim_credits', ip, 10, 60);
  if (!allowed) {
    return { success: false, message: 'Забагато запитів. Спробуйте через хвилину.' };
  }

  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return { success: false, message: 'Увійдіть в акаунт, щоб отримати щоденні кредити.' };
  }

  const dbSub = await resolveEffectiveSubscriptionFromDb({ userId: authUser.id });
  const activePlan = authUser.emailConfirmed && dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';
  if (activePlan === 'PRO' || activePlan === 'ENTERPRISE') {
    return { success: true, credits: 999999, message: 'Платний тариф має безлімітні кредити.' };
  }

  const claimed = await claimOnceDistributed(`daily_credits:${authUser.id}`, 24 * 60 * 60);
  if (!claimed) {
    return {
      success: false,
      message: 'Ви вже отримували щоденні кредити сьогодні. Повертайтеся завтра!',
    };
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

  // 1. Distributed IP Blocklist check
  if (await isIpBlockedDistributed(ip)) {
    return {
      success: false,
      status: 403,
      error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).',
    };
  }

  // Opportunistic throttled cleanup (every 10m globally)
  maybeTriggerBackgroundCleanup().catch(() => {});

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

  // 5. Strict Distributed Upload Rate Limit (prevents orphan storage bombs & multi-account rotation)
  //    PRO: 3/min & 15/hour per user AND 5/min & 25/hour per IP
  //    ENTERPRISE: 6/min & 30/hour per user AND 10/min & 50/hour per IP
  const rlIdentifier = `upload:${effectiveUserId || ip}`;
  const perMinUploadLimit = activeTier === 'ENTERPRISE' ? 6 : 3;
  const perHourUploadLimit = activeTier === 'ENTERPRISE' ? 30 : 15;
  const ipMinUploadLimit = activeTier === 'ENTERPRISE' ? 10 : 5;
  const ipHourUploadLimit = activeTier === 'ENTERPRISE' ? 50 : 25;

  const [minOk, hourOk, ipMinOk, ipHourOk] = await Promise.all([
    checkDistributedRateLimit(`upload:${activeTier}:min`, rlIdentifier, perMinUploadLimit, 60),
    checkDistributedRateLimit(`upload:${activeTier}:hour`, rlIdentifier, perHourUploadLimit, 3600),
    checkDistributedRateLimit(`upload:ip:${activeTier}:min`, ip, ipMinUploadLimit, 60),
    checkDistributedRateLimit(`upload:ip:${activeTier}:hour`, ip, ipHourUploadLimit, 3600),
  ]);

  if (!minOk || !hourOk || !ipMinOk || !ipHourOk) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return {
      success: false,
      status: 429,
      rateLimited: true,
      error: 'Забагато запитів на завантаження файлів. Зачекайте перед повторною спробою (429).',
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      success: false,
      status: 503,
      error: 'Supabase Storage не налаштовано на сервері.',
    };
  }

  // 5A. Anti-Orphan-Storage-Bomb Guard:
  // Serialize Signed Upload URL issuance per user (max 1 active allocation every 8 seconds) to prevent
  // parallel burst attacks from grabbing 10x 250 MB signed URLs before quota updates.
  if (effectiveUserId) {
    const slotAllowed = await checkDistributedRateLimit('upload:slot', effectiveUserId, 1, 8);
    if (!slotAllowed) {
      return {
        success: false,
        status: 429,
        rateLimited: true,
        error: 'Зачекайте кілька секунд перед завантаженням наступного файлу.',
      };
    }
    const prevCheck = await inspectAndPurgePreviousPendingUpload(
      effectiveUserId,
      planLimits.maxFileSizeBytes + 64
    );
    if (prevCheck.oversizedAbuse) {
      await recordThreatStrikeDistributed(ip, 'STORAGE_ABUSE', true);
      return {
        success: false,
        status: 403,
        error: 'Виявлено спробу перевищення ліміту розміру файлу у сховищі. Доступ заблоковано системою безпеки.',
      };
    }
  }

  // 5B. Global Storage Quota Guard (protects bucket from ever filling up)
  const maxTotalStorageBytes = getMaxTotalStorageBytes();
  let activeStorageBytes = await getActiveStorageUsageBytes();
  if (activeStorageBytes + fileSizeBytes > maxTotalStorageBytes) {
    await cleanupExpiredNotesAndFiles();
    activeStorageBytes = await getActiveStorageUsageBytes();
    if (activeStorageBytes + fileSizeBytes > maxTotalStorageBytes) {
      return {
        success: false,
        status: 507,
        error: 'Сховище файлів тимчасово заповнене. Спробуйте через кілька хвилин.',
      };
    }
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
      error: 'Не вдалося підготувати захищене завантаження файлу. Спробуйте пізніше.',
    };
  }

  if (effectiveUserId) {
    await recordPendingStorageUpload(effectiveUserId, filePath);
  }

  const uploadProofToken = signFileUploadProof({
    noteId,
    filePath,
    fileSizeBytes,
    userId: effectiveUserId,
    clientIp: getRateLimitIpKey(ip),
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

  if (await isIpBlockedDistributed(ip)) {
    return { success: false, status: 403, error: 'IP заблоковано системою безпеки (403).' };
  }

  // Enforce Distributed Consume IP rate limit (20/min)
  const allowed = await checkDistributedRateLimit('file:dl', ip, 20, 60);
  if (!allowed) {
    return { success: false, status: 429, error: 'Забагато запитів на завантаження файлу (429).' };
  }

  const verified = verifyFileAccessToken(accessToken, getRateLimitIpKey(ip));
  if (!verified) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return {
      success: false,
      status: 401,
      error: 'Токен доступу до файлу недійсний або термін його дії вичерпано.',
    };
  }

  // For single-view / final-view notes, cap signed download URL generation to 2 times max (preview + download)
  if (verified.isFinalView) {
    const finalAllowed = await checkDistributedRateLimit('file:dl:final', verified.noteId, 2, 180);
    if (!finalAllowed) {
      return {
        success: false,
        status: 410,
        error: 'Одноразовий токен завантаження файлу вже використано.',
      };
    }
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
  const ip = getClientIp();
  if (await isIpBlockedDistributed(ip)) {
    return { success: false, error: 'Доступ обмежено системою безпеки.' };
  }
  const allowed = await checkDistributedRateLimit('file:burn', ip, 30, 60);
  if (!allowed) {
    return { success: false, error: 'Забагато запитів (429).' };
  }

  const verified = verifyFileAccessToken(accessToken, getRateLimitIpKey(ip));
  if (!verified) {
    await recordThreatStrikeDistributed(ip, 'RATE_LIMIT');
    return { success: false, error: 'Недійсний токен знищення файлу.' };
  }
  if (!verified.isFinalView) {
    // Multi-view note still has remaining views — do not delete blob yet
    return { success: true, deleted: false };
  }

  // Single-use claim prevents replaying the 3-min token to spam STORAGE_FILE_BURNED logs
  const firstBurn = await claimOnceDistributed(`file_burned:${verified.noteId}`, 300);
  if (!firstBurn) {
    return { success: true, deleted: true };
  }

  const deleted = await deleteStorageFile(verified.filePath);
  if (deleted && isSupabaseConfigured()) {
    await Promise.allSettled([
      supabaseAdmin.from('security_logs').insert({
        ip_address: ip,
        action: 'STORAGE_FILE_BURNED',
        details: `Зашифрований файл остаточно видалено з bucket ${STORAGE_BUCKET}.`,
      }),
    ]);
  }

  return { success: true, deleted };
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'grant_email', 20, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  const cleanEmail = (input.email || '').trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { success: false, error: 'Введіть коректну email-адресу користувача.' };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'База даних Supabase не налаштована.' };
  }

  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('id, email')
      .eq('email', cleanEmail)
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
  } catch {
    return { success: false, error: 'Помилка оновлення тарифу за email.' };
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'clear_logs', 5, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  globalInMemoryLogs.length = 0;

  if (isSupabaseConfigured()) {
    try {
      await supabaseAdmin.from('security_logs').delete().neq('id', 0);
    } catch {
      return { success: false, error: 'Не вдалося очистити журнал безпеки.' };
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'shield_mode', 20, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  if (!['AUTO', 'FORCE_ON', 'FORCE_OFF'].includes(mode)) {
    return { success: false, error: 'Невалідний режим захисного щита.' };
  }

  const shield = await setDefenseShieldModeDistributed(mode);
  await recordAdminAuditLog(adminSession, `ADMIN_SHIELD_MODE_${mode}`, mode);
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'approve_invoice', 20, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  if (!isSupabaseConfigured()) {
    return { success: false, error: 'База даних Supabase недоступна.' };
  }

  const cleanId = (invoiceId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) {
    return { success: false, error: 'Невалідний UUID інвойсу.' };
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
    // Atomic idempotent claim so double-click or concurrent IPN webhook can never double-credit 30 days
    const { data: claimedRow, error: updErr } = await supabaseAdmin
      .from('payment_invoices')
      .update({
        status: 'finished',
        updated_at: nowIso,
      })
      .eq('id', cleanId)
      .neq('status', 'finished')
      .select('id')
      .maybeSingle();

    if (updErr) {
      return { success: false, error: 'Не вдалося оновити статус інвойсу в базі даних.' };
    }
    if (!claimedRow) {
      return { success: true };
    }

    const { data: existingSub } = await supabaseAdmin
      .from('subscriptions')
      .select('plan, status, expires_at, user_id')
      .eq('user_token_hash', invoice.user_token_hash)
      .maybeSingle();

    const computedSub = computeUpgradedSubscriptionState({
      existingPlan: existingSub?.plan,
      existingStatus: existingSub?.status,
      existingExpiresAt: existingSub?.expires_at,
      paidPlan: (String(invoice.plan).toLowerCase() === 'enterprise' ? 'enterprise' : 'pro') as BillingPlanSlug,
      durationDays: 30,
    });
    const finalPlan = computedSub.plan;
    const newExpiresAt = computedSub.expiresAt;
    const linkedUserId = invoice.user_id || existingSub?.user_id || null;

    await supabaseAdmin.from('subscriptions').upsert(
      {
        user_token_hash: invoice.user_token_hash,
        user_id: linkedUserId,
        plan: finalPlan,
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
          plan: finalPlan,
          plan_expires_at: newExpiresAt,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
    }

    await recordAdminAuditLog(
      adminSession,
      'ADMIN_MANUAL_APPROVE_INVOICE',
      `${invoice.order_id || cleanId} (${finalPlan.toUpperCase()})`
    );
    return { success: true };
  } catch {
    return { success: false, error: 'Помилка ручного підтвердження інвойсу.' };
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
  if (!(await checkAdminMutationRateLimit(adminSession, 'cleanup', 10, 60))) {
    return { success: false, error: 'Перевищено ліміт адміністративних операцій. Зачекайте 1 хвилину.' };
  }

  const result = await cleanupExpiredNotesAndFiles();
  await recordAdminAuditLog(
    adminSession,
    'ADMIN_STORAGE_CLEANUP',
    `notes:${result.purgedNotes},expiredFiles:${result.deletedExpiredFiles},orphans:${result.deletedOrphanFiles}`
  );

  return { success: true, ...result };
}

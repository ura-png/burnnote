import { Redis } from '@upstash/redis';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { getRateLimitIpKey, normalizeIp } from '@/lib/client-ip';

/**
 * Unified Distributed Security Engine (Rate Limiting, IP Bans, Anti-Bruteforce, Autonomous Threat Shield)
 *
 * 3-Tier Resilience Architecture:
 *   Tier 1: Upstash Redis (fast-fail 800ms circuit breaker; never hangs requests if Upstash is archived/unreachable)
 *   Tier 2: Supabase PostgreSQL atomic RPCs (`check_rate_limit`, `record_threat_strike_db`, `is_ip_blocked_db`)
 *           -> Guarantees 100% global enforcement across ALL Vercel Serverless instances even if Redis is dead!
 *   Tier 3: Bounded in-memory Map fallback (capped size so RAM can never leak)
 */

// ==============================================================================
// 1. Redis Client & Fast-Fail Circuit Breaker
// ==============================================================================

let redisClient: Redis | null = null;
let redisUnhealthyUntil = 0;
let pgSecurityRpcUnavailableUntil = 0;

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
      retry: false,
    });
  } catch {
    redisClient = null;
  }
}

export function isRedisHealthy(): boolean {
  return Boolean(redisClient) && Date.now() >= redisUnhealthyUntil;
}

export function isPgSecurityRpcHealthy(): boolean {
  return isSupabaseConfigured() && Date.now() >= pgSecurityRpcUnavailableUntil;
}

export async function withRedisTimeout<T>(op: (client: Redis) => Promise<T>, timeoutMs = 800): Promise<T | null> {
  if (!isRedisHealthy() || !redisClient) return null;
  try {
    return await Promise.race([
      op(redisClient),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis timeout')), timeoutMs)
      ),
    ]);
  } catch {
    redisUnhealthyUntil = Date.now() + 60_000;
    return null;
  }
}

export async function getRedisHealthStatus(): Promise<{
  status: 'ONLINE' | 'FALLBACK' | 'ERROR';
  latencyMs: number;
}> {
  if (!redisClient) {
    return { status: 'FALLBACK', latencyMs: 0 };
  }
  const start = performance.now();
  const pong = await withRedisTimeout((c) => c.ping(), 800);
  if (pong) {
    return { status: 'ONLINE', latencyMs: Math.round(performance.now() - start) };
  }
  return { status: 'FALLBACK', latencyMs: 0 };
}

// ==============================================================================
// 2. Bounded In-Memory Fallback Stores (Capped to prevent memory exhaustion)
// ==============================================================================

const MAX_INMEM_ENTRIES = 5000;

const inMemRateLimits = new Map<string, { count: number; resetAt: number }>();
const inMemBlockedIps = new Map<string, number>(); // ip -> expiresAtMs
const inMemStrikes = new Map<string, { count: number; resetAt: number }>();
const inMemBruteForce = new Map<string, { count: number; lockedUntil: number }>();
const inMemLogDedup = new Map<string, number>(); // key -> nextAllowedMs
const inMemClaims = new Map<string, number>(); // key -> expiresAtMs

let inMemGlobalSpikes: number[] = [];
let inMemShieldMode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF' = 'AUTO';
let inMemAutoShieldUntil = 0;

function pruneMapIfNeeded<K, V>(map: Map<K, V>, maxSize = MAX_INMEM_ENTRIES) {
  if (map.size < maxSize) return;
  const excess = Math.max(1, Math.floor(maxSize * 0.25));
  let removed = 0;
  for (const key of map.keys()) {
    map.delete(key);
    removed++;
    if (removed >= excess) break;
  }
}

function checkInMemoryRateLimit(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  const rec = inMemRateLimits.get(key);
  if (!rec || now >= rec.resetAt) {
    pruneMapIfNeeded(inMemRateLimits);
    inMemRateLimits.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  if (rec.count >= limit) {
    return false;
  }
  rec.count += 1;
  return true;
}

// ==============================================================================
// 3. Distributed Rate Limiter (Redis -> Postgres RPC -> SecurityLogs/RAM)
// ==============================================================================

export async function checkDistributedRateLimit(
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  // Normalize IPv4-mapped IPv6 and collapse global IPv6 to /64 subnet to prevent IPv6 rotation bypass
  const normalizedId = identifier.startsWith('ip:')
    ? `ip:${getRateLimitIpKey(identifier.slice(3))}`
    : normalizeIp(identifier)
    ? getRateLimitIpKey(identifier)
    : identifier;
  const key = `burnnote:rl:${bucket}:${normalizedId}`;

  // Tier 1: Upstash Redis atomic fixed/sliding window via INCR + EXPIRE
  if (isRedisHealthy()) {
    const count = await withRedisTimeout(async (c) => {
      const val = await c.incr(key);
      if (val === 1) {
        await c.expire(key, windowSeconds);
      }
      return val;
    });
    if (typeof count === 'number') {
      return count <= maxRequests;
    }
  }

  // Tier 2: Supabase PostgreSQL atomic RPC `check_rate_limit`
  if (isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('check_rate_limit', {
        p_key: key,
        p_limit: maxRequests,
        p_window_seconds: windowSeconds,
      });

      if (!error && Array.isArray(data) && data.length > 0 && typeof data[0]?.allowed === 'boolean') {
        return Boolean(data[0].allowed);
      }
      if (error && (error.code === 'PGRST202' || error.message?.includes('check_rate_limit'))) {
        // Migration not applied yet — pause RPC calls for 60s
        pgSecurityRpcUnavailableUntil = Date.now() + 60_000;
      }
    } catch {
      pgSecurityRpcUnavailableUntil = Date.now() + 30_000;
    }
  }

  // Tier 2B (Pre-migration distributed safety net for note creation):
  // If Redis is dead AND stage6 SQL migration isn't applied yet, enforce rate limit via existing `security_logs`
  if (isSupabaseConfigured() && bucket.startsWith('create:')) {
    try {
      const windowAgoIso = new Date(Date.now() - windowSeconds * 1000).toISOString();
      const ipMatch = identifier.replace(/^ip:/, '');
      if (!ipMatch.startsWith('user:')) {
        const { count } = await supabaseAdmin
          .from('security_logs')
          .select('id', { count: 'exact', head: true })
          .eq('ip_address', ipMatch)
          .eq('action', 'NOTE_CREATED')
          .gte('created_at', windowAgoIso);
        if (typeof count === 'number' && count >= maxRequests) {
          return false;
        }
      }
    } catch {}
  }

  // Tier 3: Bounded in-memory fallback
  return checkInMemoryRateLimit(key, maxRequests, windowSeconds);
}

// ==============================================================================
// 4. Distributed IP Blocklist (Redis + Postgres + RAM)
// ==============================================================================

export async function isIpBlockedDistributed(ip: string): Promise<boolean> {
  const raw = (ip || '').trim();
  if (!raw || raw === 'unknown') return false;
  const cleanIp = normalizeIp(raw) || raw.toLowerCase();
  const subnetKey = getRateLimitIpKey(cleanIp);
  const candidates = subnetKey !== cleanIp ? [cleanIp, subnetKey] : [cleanIp];

  const now = Date.now();
  for (const key of candidates) {
    const memExp = inMemBlockedIps.get(key);
    if (memExp) {
      if (now < memExp) return true;
      inMemBlockedIps.delete(key);
    }
  }

  // Tier 1: Redis
  if (isRedisHealthy()) {
    for (const key of candidates) {
      const blocked = await withRedisTimeout((c) => c.get(`burnnote:blocked_ip:${key}`));
      if (blocked) {
        pruneMapIfNeeded(inMemBlockedIps);
        inMemBlockedIps.set(key, now + 60_000);
        return true;
      }
    }
  }

  // Tier 2: Postgres RPC `is_ip_blocked_db`
  if (isPgSecurityRpcHealthy()) {
    try {
      for (const key of candidates) {
        const { data, error } = await supabaseAdmin.rpc('is_ip_blocked_db', { p_ip: key });
        if (!error && typeof data === 'boolean') {
          if (data) {
            pruneMapIfNeeded(inMemBlockedIps);
            inMemBlockedIps.set(key, now + 60_000);
            return true;
          }
        } else if (error && (error.code === 'PGRST202' || error.message?.includes('is_ip_blocked_db'))) {
          pgSecurityRpcUnavailableUntil = Date.now() + 60_000;
          break;
        }
      }
    } catch {}
  }

  return false;
}

export async function blockIpDistributed(
  ip: string,
  reason = 'MANUAL_ADMIN_BLOCK',
  ttlSeconds = 24 * 60 * 60
): Promise<void> {
  const cleanIp = getRateLimitIpKey(ip);
  if (!cleanIp || cleanIp === 'unknown') return;

  pruneMapIfNeeded(inMemBlockedIps);
  inMemBlockedIps.set(cleanIp, Date.now() + ttlSeconds * 1000);

  if (isRedisHealthy()) {
    await withRedisTimeout((c) =>
      Promise.all([
        c.set(`burnnote:blocked_ip:${cleanIp}`, '1', { ex: ttlSeconds }),
        c.sadd('burnnote:blocked_ips_set', cleanIp),
      ])
    );
  }

  if (isPgSecurityRpcHealthy()) {
    try {
      await supabaseAdmin.rpc('set_ip_block_db', {
        p_ip: cleanIp,
        p_reason: reason,
        p_ttl_seconds: ttlSeconds,
      });
    } catch {}
  }
}

export async function unblockIpDistributed(ip: string): Promise<void> {
  const raw = (ip || '').trim();
  if (!raw) return;
  const normalized = normalizeIp(raw) || raw;
  const subnet = getRateLimitIpKey(normalized);
  const targets = Array.from(new Set([raw, normalized, subnet]));

  for (const target of targets) {
    inMemBlockedIps.delete(target);

    if (isRedisHealthy()) {
      await withRedisTimeout((c) =>
        Promise.all([
          c.del(`burnnote:blocked_ip:${target}`),
          c.srem('burnnote:blocked_ips_set', target),
        ])
      );
    }

    if (isPgSecurityRpcHealthy()) {
      try {
        await supabaseAdmin.rpc('unblock_ip_db', { p_ip: target });
      } catch {}
    }
  }
}

export async function listBlockedIpsDistributed(): Promise<string[]> {
  const now = Date.now();
  const result = new Set<string>();

  for (const [ip, exp] of inMemBlockedIps.entries()) {
    if (exp > now) result.add(ip);
    else inMemBlockedIps.delete(ip);
  }

  if (isRedisHealthy()) {
    const redisBlocked = await withRedisTimeout((c) => c.smembers('burnnote:blocked_ips_set'));
    if (Array.isArray(redisBlocked)) {
      for (const item of redisBlocked) {
        if (typeof item === 'string' && item) result.add(item);
      }
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const { data } = await supabaseAdmin
        .from('blocked_ips')
        .select('ip_address')
        .gt('expires_at', new Date().toISOString())
        .limit(200);
      if (Array.isArray(data)) {
        for (const row of data as any[]) {
          if (row.ip_address) result.add(String(row.ip_address));
        }
      }
    } catch {}
  }

  return Array.from(result);
}

// ==============================================================================
// 5. Autonomous Threat Shield (IPS) — Strikes, Auto-Ban, Global Under-Attack Mode
// ==============================================================================

export interface DefenseShieldState {
  mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF';
  isUnderAttackActive: boolean;
  autoTriggeredUntil: string | null;
  globalSpikesLast5m: number;
}

export async function recordThreatStrikeDistributed(
  ip: string,
  reason: 'RATE_LIMIT' | 'BRUTEFORCE_LOCKOUT' | 'ADMIN_BREACH' | 'STORAGE_ABUSE',
  immediateBan = false
): Promise<{ ipAutoBanned: boolean; autoShieldTriggered: boolean }> {
  const raw = (ip || '').trim();
  if (!raw || raw === 'unknown') {
    return { ipAutoBanned: false, autoShieldTriggered: false };
  }
  const cleanIp = getRateLimitIpKey(raw);
  if (
    process.env.NODE_ENV !== 'production' &&
    (cleanIp === '127.0.0.1' || cleanIp === '::1')
  ) {
    return { ipAutoBanned: false, autoShieldTriggered: false };
  }

  const strikeWeight = immediateBan || reason === 'ADMIN_BREACH' || reason === 'STORAGE_ABUSE' ? 3 : 1;
  const banSeconds = 24 * 60 * 60;
  const shieldDurationSec = 15 * 60;
  let ipAutoBanned = false;
  let autoShieldTriggered = false;
  let handledByDistributedStore = false;

  // Tier 1: Upstash Redis (ONLY when healthy!)
  if (isRedisHealthy()) {
    const redisRes = await withRedisTimeout(async (c) => {
      const strikeKey = `burnnote:shield:strikes:${cleanIp}`;
      const currentStrikes = await c.incrby(strikeKey, strikeWeight);
      if (currentStrikes <= strikeWeight) {
        await c.expire(strikeKey, 600);
      }
      let banned = false;
      if (currentStrikes >= 3) {
        banned = true;
        await Promise.all([
          c.set(`burnnote:blocked_ip:${cleanIp}`, '1', { ex: banSeconds }),
          c.sadd('burnnote:blocked_ips_set', cleanIp),
        ]);
      }

      const globalKey = 'burnnote:shield:global_spikes';
      const totalSpikes = await c.incr(globalKey);
      if (totalSpikes === 1) {
        await c.expire(globalKey, 300);
      }
      let shieldTriggered = false;
      if (totalSpikes >= 12) {
        const autoUntilMs = Date.now() + shieldDurationSec * 1000;
        await c.set('burnnote:shield:auto_until', String(autoUntilMs), { ex: shieldDurationSec });
        shieldTriggered = true;
      }
      return { banned, shieldTriggered };
    });

    if (redisRes) {
      handledByDistributedStore = true;
      ipAutoBanned = redisRes.banned;
      autoShieldTriggered = redisRes.shieldTriggered;
      if (ipAutoBanned) {
        pruneMapIfNeeded(inMemBlockedIps);
        inMemBlockedIps.set(cleanIp, Date.now() + banSeconds * 1000);
      }
      if (autoShieldTriggered) {
        inMemAutoShieldUntil = Date.now() + shieldDurationSec * 1000;
      }
    }
  }

  // Tier 2: Supabase PostgreSQL atomic RPC `record_threat_strike_db`
  if (!handledByDistributedStore && isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('record_threat_strike_db', {
        p_ip: cleanIp,
        p_reason: reason,
        p_weight: strikeWeight,
        p_ban_seconds: banSeconds,
        p_shield_threshold: 12,
        p_shield_seconds: shieldDurationSec,
      });

      if (!error && Array.isArray(data) && data.length > 0) {
        handledByDistributedStore = true;
        ipAutoBanned = Boolean(data[0].ip_auto_banned);
        autoShieldTriggered = Boolean(data[0].auto_shield_triggered);
        if (ipAutoBanned) {
          pruneMapIfNeeded(inMemBlockedIps);
          inMemBlockedIps.set(cleanIp, Date.now() + banSeconds * 1000);
        }
        if (autoShieldTriggered) {
          inMemAutoShieldUntil = Date.now() + shieldDurationSec * 1000;
        }
      } else if (error && (error.code === 'PGRST202' || error.message?.includes('record_threat_strike_db'))) {
        pgSecurityRpcUnavailableUntil = Date.now() + 60_000;
      }
    } catch {}
  }

  // Tier 3: In-Memory fallback (ALWAYS executes if Redis & Postgres RPC both failed!)
  if (!handledByDistributedStore) {
    const now = Date.now();
    const rec = inMemStrikes.get(cleanIp);
    const nextCount = !rec || now > rec.resetAt ? strikeWeight : rec.count + strikeWeight;
    pruneMapIfNeeded(inMemStrikes);
    inMemStrikes.set(cleanIp, { count: nextCount, resetAt: now + 10 * 60 * 1000 });
    if (nextCount >= 3) {
      ipAutoBanned = true;
      pruneMapIfNeeded(inMemBlockedIps);
      inMemBlockedIps.set(cleanIp, now + banSeconds * 1000);
    }

    inMemGlobalSpikes = inMemGlobalSpikes.filter((ts) => now - ts < 5 * 60 * 1000);
    inMemGlobalSpikes.push(now);
    if (inMemGlobalSpikes.length >= 12) {
      inMemAutoShieldUntil = now + shieldDurationSec * 1000;
      autoShieldTriggered = true;
    }
  }

  // Sync auto-ban into Postgres `blocked_ips` even when Redis handled it, and log once
  if (ipAutoBanned) {
    if (isPgSecurityRpcHealthy()) {
      supabaseAdmin
        .rpc('set_ip_block_db', {
          p_ip: cleanIp,
          p_reason: `AUTO_${reason}`,
          p_ttl_seconds: banSeconds,
        })
        .then(() => {}, () => {});
    }
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`autoban:${cleanIp}`, 300_000)) {
      const safeIp = sanitizeLogText(cleanIp, 64);
      const safeReason = sanitizeLogText(reason, 64);
      supabaseAdmin
        .from('security_logs')
        .insert({
          ip_address: safeIp,
          action: 'AUTO_IP_BANNED',
          details: `Автономний щит автоматично заблокував IP ${safeIp} на 24 год (причина: ${safeReason}).`,
        })
        .then(() => {}, () => {});
    }
  }

  return { ipAutoBanned, autoShieldTriggered };
}

export async function getDefenseShieldStateDistributed(): Promise<DefenseShieldState> {
  let mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF' = inMemShieldMode;
  let autoUntilMs = inMemAutoShieldUntil;
  let globalSpikes = inMemGlobalSpikes.filter((ts) => Date.now() - ts < 5 * 60 * 1000).length;
  let resolvedFromDistributed = false;

  if (isRedisHealthy()) {
    const stored = await withRedisTimeout((c) =>
      Promise.all([
        c.get('burnnote:shield:mode'),
        c.get('burnnote:shield:auto_until'),
        c.get('burnnote:shield:global_spikes'),
      ])
    );
    if (stored) {
      resolvedFromDistributed = true;
      const [storedMode, storedUntil, storedSpikes] = stored;
      if (storedMode === 'AUTO' || storedMode === 'FORCE_ON' || storedMode === 'FORCE_OFF') {
        mode = storedMode;
        inMemShieldMode = storedMode;
      }
      if (storedUntil) {
        const parsed = Number(storedUntil);
        if (Number.isFinite(parsed)) autoUntilMs = parsed;
      }
      if (storedSpikes) {
        const parsedSpikes = Number(storedSpikes);
        if (Number.isFinite(parsedSpikes)) globalSpikes = parsedSpikes;
      }
    }
  }

  if (!resolvedFromDistributed && isSupabaseConfigured()) {
    try {
      const { data } = await supabaseAdmin
        .from('security_state')
        .select('state_key, state_value, expires_at')
        .in('state_key', ['shield_mode', 'shield_auto_until', 'shield_global_spikes']);
      if (Array.isArray(data)) {
        const now = Date.now();
        for (const row of data as any[]) {
          const notExpired = !row.expires_at || new Date(row.expires_at).getTime() > now;
          if (!notExpired) continue;
          if (row.state_key === 'shield_mode') {
            if (row.state_value === 'AUTO' || row.state_value === 'FORCE_ON' || row.state_value === 'FORCE_OFF') {
              mode = row.state_value;
              inMemShieldMode = row.state_value;
            }
          } else if (row.state_key === 'shield_auto_until') {
            const parsed = Number(row.state_value);
            if (Number.isFinite(parsed)) autoUntilMs = parsed;
          } else if (row.state_key === 'shield_global_spikes') {
            const parsed = Number(row.state_value);
            if (Number.isFinite(parsed)) globalSpikes = parsed;
          }
        }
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

export async function setDefenseShieldModeDistributed(
  mode: 'AUTO' | 'FORCE_ON' | 'FORCE_OFF'
): Promise<DefenseShieldState> {
  inMemShieldMode = mode;
  if (mode === 'FORCE_OFF') {
    inMemAutoShieldUntil = 0;
    inMemGlobalSpikes = [];
  }

  if (isRedisHealthy()) {
    await withRedisTimeout(async (c) => {
      await c.set('burnnote:shield:mode', mode);
      if (mode === 'FORCE_OFF') {
        await Promise.all([
          c.del('burnnote:shield:auto_until'),
          c.del('burnnote:shield:global_spikes'),
        ]);
      }
    });
  }

  if (isSupabaseConfigured()) {
    try {
      const nowIso = new Date().toISOString();
      await supabaseAdmin.from('security_state').upsert(
        {
          state_key: 'shield_mode',
          state_value: mode,
          expires_at: null,
          updated_at: nowIso,
        },
        { onConflict: 'state_key' }
      );
      if (mode === 'FORCE_OFF') {
        await supabaseAdmin
          .from('security_state')
          .delete()
          .in('state_key', ['shield_auto_until', 'shield_global_spikes']);
      }
    } catch {}
  }

  return getDefenseShieldStateDistributed();
}

// ==============================================================================
// 6. Anti-Bruteforce Note Password Protection (Redis -> Postgres -> RAM)
// ==============================================================================

export async function checkAntiBruteforceDistributed(
  noteId: string,
  ip: string
): Promise<{ locked: boolean; remainingAttempts: number }> {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;

  if (isRedisHealthy()) {
    const attemptsStr = await withRedisTimeout((c) => c.get(lockKey));
    if (attemptsStr !== null) {
      const attempts = parseInt(String(attemptsStr), 10) || 0;
      if (attempts >= 3) return { locked: true, remainingAttempts: 0 };
      return { locked: false, remainingAttempts: Math.max(0, 3 - attempts) };
    }
  }

  if (isSupabaseConfigured() && isPgSecurityRpcHealthy()) {
    try {
      const { data } = await supabaseAdmin
        .from('rate_limit_buckets')
        .select('count, reset_at')
        .eq('bucket_key', lockKey)
        .maybeSingle();
      if (data && new Date(data.reset_at).getTime() > Date.now()) {
        const attempts = Number(data.count) || 0;
        if (attempts >= 3) return { locked: true, remainingAttempts: 0 };
        return { locked: false, remainingAttempts: Math.max(0, 3 - attempts) };
      }
    } catch {}
  }

  const record = inMemBruteForce.get(lockKey);
  const now = Date.now();
  if (record) {
    if (now < record.lockedUntil) return { locked: true, remainingAttempts: 0 };
    if (now > record.lockedUntil && record.count >= 3) {
      inMemBruteForce.delete(lockKey);
      return { locked: false, remainingAttempts: 3 };
    }
    return { locked: false, remainingAttempts: Math.max(0, 3 - record.count) };
  }
  return { locked: false, remainingAttempts: 3 };
}

export async function recordFailedBruteforceDistributed(
  noteId: string,
  ip: string
): Promise<{ locked: boolean; remainingAttempts: number }> {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;
  const lockoutSec = 15 * 60;

  if (isRedisHealthy()) {
    const current = await withRedisTimeout(async (c) => {
      const val = await c.incr(lockKey);
      if (val === 1) await c.expire(lockKey, lockoutSec);
      return val;
    });
    if (typeof current === 'number') {
      return { locked: current >= 3, remainingAttempts: Math.max(0, 3 - current) };
    }
  }

  if (isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('check_rate_limit', {
        p_key: lockKey,
        p_limit: 2, // 3rd attempt returns allowed=false, current_count=3
        p_window_seconds: lockoutSec,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const current = Number(data[0].current_count) || 1;
        return { locked: current >= 3, remainingAttempts: Math.max(0, 3 - current) };
      }
    } catch {}
  }

  pruneMapIfNeeded(inMemBruteForce);
  const record = inMemBruteForce.get(lockKey) || { count: 0, lockedUntil: 0 };
  record.count += 1;
  if (record.count >= 3) {
    record.lockedUntil = Date.now() + lockoutSec * 1000;
  }
  inMemBruteForce.set(lockKey, record);
  return { locked: record.count >= 3, remainingAttempts: Math.max(0, 3 - record.count) };
}

export async function clearBruteforceLockDistributed(noteId: string, ip: string): Promise<void> {
  const lockKey = `burnnote:brute:${noteId}:${ip}`;
  inMemBruteForce.delete(lockKey);

  if (isRedisHealthy()) {
    await withRedisTimeout((c) => c.del(lockKey));
  }
  if (isSupabaseConfigured()) {
    supabaseAdmin
      .from('rate_limit_buckets')
      .delete()
      .eq('bucket_key', lockKey)
      .then(() => {}, () => {});
  }
}

// ==============================================================================
// 7. Distributed Single-Use Claims & Log Flood Deduplication
// ==============================================================================

/**
 * Atomically claims a key once for `ttlSeconds` (returns true on first claim, false if already claimed).
 * Used for: uploadProofToken single-use replay prevention, daily credits cooldown, throttled background cleanup lock.
 */
export async function claimOnceDistributed(key: string, ttlSeconds: number): Promise<boolean> {
  const fullKey = `burnnote:claim:${key}`;

  if (isRedisHealthy()) {
    const ok = await withRedisTimeout((c) => c.set(fullKey, '1', { nx: true, ex: ttlSeconds }));
    if (ok !== null) {
      return ok === 'OK';
    }
  }

  if (isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('check_rate_limit', {
        p_key: fullKey,
        p_limit: 1,
        p_window_seconds: ttlSeconds,
      });
      if (!error && Array.isArray(data) && data.length > 0 && typeof data[0]?.allowed === 'boolean') {
        return Boolean(data[0].allowed);
      }
    } catch {}
  }

  const now = Date.now();
  const existingExp = inMemClaims.get(fullKey);
  if (existingExp && now < existingExp) {
    return false;
  }
  pruneMapIfNeeded(inMemClaims);
  inMemClaims.set(fullKey, now + ttlSeconds * 1000);
  return true;
}

/**
 * Prevents attackers from filling `public.security_logs` by deduplicating noisy log events
 * (e.g. RATE_LIMIT_EXCEEDED) per key within `cooldownMs`.
 */
export function shouldLogSecurityEvent(key: string, cooldownMs = 60_000): boolean {
  const now = Date.now();
  const nextAllowed = inMemLogDedup.get(key) || 0;
  if (now < nextAllowed) return false;
  pruneMapIfNeeded(inMemLogDedup, 2000);
  inMemLogDedup.set(key, now + cooldownMs);
  return true;
}

function sanitizeLogText(value: string, maxLen = 280): string {
  return (value || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Server-only helper to log unauthorized /security page access attempts (never exposed as a public Server Action).
 */
export async function logUnauthorizedAdminPageAttempt(ip: string): Promise<void> {
  const cleanIp = sanitizeLogText(ip || '127.0.0.1', 64);
  if (!shouldLogSecurityEvent(`unauth_admin:${cleanIp}`, 60_000)) {
    return;
  }
  await recordThreatStrikeDistributed(cleanIp, 'RATE_LIMIT', false);
  if (isSupabaseConfigured()) {
    try {
      await supabaseAdmin.from('security_logs').insert({
        ip_address: cleanIp,
        action: 'UNAUTHORIZED_ADMIN_ATTEMPT',
        details: 'Спроба несанкціонованого доступу до панелі /security без валідного доступу адміністратора.',
      });
    } catch {}
  }
}

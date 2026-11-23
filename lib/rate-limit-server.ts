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
  const now = Date.now();
  // First pass: evict strictly expired entries so active IP bans / revoked JTIs are never pushed out prematurely
  for (const [key, val] of map.entries()) {
    if (
      (typeof val === 'number' && val <= now) ||
      (val && typeof val === 'object' && 'resetAt' in val && typeof (val as any).resetAt === 'number' && (val as any).resetAt <= now) ||
      (val && typeof val === 'object' && 'lockedUntil' in val && typeof (val as any).lockedUntil === 'number' && (val as any).lockedUntil > 0 && (val as any).lockedUntil <= now)
    ) {
      map.delete(key);
    }
  }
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

function normalizeRateLimitIdentifier(identifier: string): string {
  const raw = (identifier || '').trim();
  if (!raw) return 'unknown';

  // Direct IP address
  if (normalizeIp(raw)) {
    return getRateLimitIpKey(raw);
  }

  // Prefixed identifier containing a trailing IP (e.g. `ip:<ip>`, `meta:<ip>`, `<noteId>:<ip>`, `upload:<ip>`)
  const firstColon = raw.indexOf(':');
  if (firstColon > 0 && firstColon < raw.length - 1) {
    const prefix = raw.slice(0, firstColon);
    const tail = raw.slice(firstColon + 1);
    if (normalizeIp(tail)) {
      return `${prefix}:${getRateLimitIpKey(tail)}`;
    }
  }

  return raw;
}

export async function checkDistributedRateLimit(
  bucket: string,
  identifier: string,
  maxRequests: number,
  windowSeconds: number
): Promise<boolean> {
  // Normalize IPv4-mapped IPv6 and collapse global IPv6 to /64 subnet across BOTH bare and prefixed identifiers
  const normalizedId = normalizeRateLimitIdentifier(identifier);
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

export interface BlockedIpDetail {
  ip: string;
  reason: string;
  expiresAt: string | null;
}

export async function listBlockedIpDetailsDistributed(): Promise<BlockedIpDetail[]> {
  const now = Date.now();
  const byIp = new Map<string, BlockedIpDetail>();

  for (const [ip, exp] of inMemBlockedIps.entries()) {
    if (exp > now) {
      byIp.set(ip, {
        ip,
        reason: 'ACTIVE_BLOCK',
        expiresAt: new Date(exp).toISOString(),
      });
    } else {
      inMemBlockedIps.delete(ip);
    }
  }

  if (isRedisHealthy()) {
    const redisBlocked = await withRedisTimeout((c) => c.smembers('burnnote:blocked_ips_set'));
    if (Array.isArray(redisBlocked)) {
      for (const item of redisBlocked) {
        if (typeof item === 'string' && item && !byIp.has(item)) {
          byIp.set(item, { ip: item, reason: 'REDIS_BLOCK', expiresAt: null });
        }
      }
    }
  }

  if (isSupabaseConfigured()) {
    try {
      const { data } = await supabaseAdmin
        .from('blocked_ips')
        .select('ip_address, reason, expires_at')
        .gt('expires_at', new Date().toISOString())
        .order('expires_at', { ascending: false })
        .limit(200);
      if (Array.isArray(data)) {
        for (const row of data as any[]) {
          if (row.ip_address) {
            byIp.set(String(row.ip_address), {
              ip: String(row.ip_address),
              reason: String(row.reason || 'AUTO_BAN'),
              expiresAt: row.expires_at ? String(row.expires_at) : null,
            });
          }
        }
      }
    } catch {}
  }

  return Array.from(byIp.values());
}

export async function unblockAllIpsDistributed(): Promise<number> {
  const existing = await listBlockedIpDetailsDistributed();
  inMemBlockedIps.clear();

  const tasks: PromiseLike<unknown>[] = [];
  if (isRedisHealthy() && existing.length > 0) {
    tasks.push(
      withRedisTimeout(async (c) => {
        const keys = existing.map((e) => `burnnote:blocked_ip:${e.ip}`);
        if (keys.length > 0) {
          await c.del(...keys);
        }
        await c.del('burnnote:blocked_ips_set');
      })
    );
  }
  if (isSupabaseConfigured()) {
    tasks.push(supabaseAdmin.from('blocked_ips').delete().neq('ip_address', ''));
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
  return existing.length;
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

  // Sync auto-ban into Postgres `blocked_ips` and log once (awaited via allSettled so Vercel Lambda never drops it)
  if (ipAutoBanned) {
    const syncTasks: PromiseLike<unknown>[] = [];
    if (isPgSecurityRpcHealthy()) {
      syncTasks.push(
        supabaseAdmin.rpc('set_ip_block_db', {
          p_ip: cleanIp,
          p_reason: `AUTO_${reason}`,
          p_ttl_seconds: banSeconds,
        })
      );
    }
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`autoban:${cleanIp}`, 300_000)) {
      const safeIp = sanitizeLogText(cleanIp, 64);
      const safeReason = sanitizeLogText(reason, 64);
      syncTasks.push(
        supabaseAdmin.from('security_logs').insert({
          ip_address: safeIp,
          action: 'AUTO_IP_BANNED',
          details: `Автономний щит автоматично заблокував IP ${safeIp} на 24 год (причина: ${safeReason}).`,
        })
      );
    }
    if (syncTasks.length > 0) {
      await Promise.allSettled(syncTasks);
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
//    - Normalizes IPv6 to /64 subnet to block address-rotation bypasses
//    - Supports atomic pre-reservation to eliminate parallel brute-force races
//    - Tracks global per-note failures across ALL IPs to auto-burn under botnet attack
// ==============================================================================

const GLOBAL_NOTE_AUTOBURN_THRESHOLD = 10;

export async function checkAntiBruteforceDistributed(
  noteId: string,
  ip: string
): Promise<{ locked: boolean; remainingAttempts: number }> {
  const ipKey = getRateLimitIpKey(ip);
  const lockKey = `burnnote:brute:${noteId}:${ipKey}`;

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

/**
 * Atomically reserves one password attempt slot BEFORE verifying `password_hash`.
 * Defeats parallel race-condition brute-force attacks (e.g., 10 simultaneous requests testing 10 passwords):
 * - Attempts 1, 2, 3 -> `allowedToVerify: true` (`attemptNumber` = 1..3, `remainingIfWrong` = 2..0)
 * - Attempt >= 4     -> `allowedToVerify: false` (`locked: true`), rejected immediately without comparing hash!
 * On correct password within slots 1..3, caller invokes `clearBruteforceLockDistributed`.
 */
export async function reserveBruteforceAttemptDistributed(
  noteId: string,
  ip: string
): Promise<{
  allowedToVerify: boolean;
  attemptNumber: number;
  locked: boolean;
  remainingAttempts: number;
}> {
  const ipKey = getRateLimitIpKey(ip);
  const lockKey = `burnnote:brute:${noteId}:${ipKey}`;
  const lockoutSec = 15 * 60;

  if (isRedisHealthy()) {
    const current = await withRedisTimeout(async (c) => {
      const val = await c.incr(lockKey);
      if (val === 1) await c.expire(lockKey, lockoutSec);
      return val;
    });
    if (typeof current === 'number') {
      return {
        allowedToVerify: current <= 3,
        attemptNumber: current,
        locked: current >= 3,
        remainingAttempts: Math.max(0, 3 - current),
      };
    }
  }

  if (isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('check_rate_limit', {
        p_key: lockKey,
        p_limit: 3,
        p_window_seconds: lockoutSec,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const current = Number(data[0].current_count) || 1;
        return {
          allowedToVerify: current <= 3,
          attemptNumber: current,
          locked: current >= 3,
          remainingAttempts: Math.max(0, 3 - current),
        };
      }
    } catch {}
  }

  pruneMapIfNeeded(inMemBruteForce);
  const now = Date.now();
  const existing = inMemBruteForce.get(lockKey);
  const record =
    existing && (existing.lockedUntil === 0 || now < existing.lockedUntil)
      ? existing
      : { count: 0, lockedUntil: 0 };
  record.count += 1;
  if (record.count >= 3 && record.lockedUntil === 0) {
    record.lockedUntil = now + lockoutSec * 1000;
  }
  inMemBruteForce.set(lockKey, record);
  return {
    allowedToVerify: record.count <= 3,
    attemptNumber: record.count,
    locked: record.count >= 3,
    remainingAttempts: Math.max(0, 3 - record.count),
  };
}

/**
 * Global anti-botnet failed password counter per note across ALL IP addresses.
 * Once a password-protected note sustains >= 10 failed attempts globally (e.g. distributed proxy botnet),
 * returns `shouldAutoBurn: true` so the note and its encrypted file are immediately obliterated.
 */
export async function recordGlobalNotePasswordFailureDistributed(
  noteId: string
): Promise<{ totalFailures: number; shouldAutoBurn: boolean }> {
  const globalKey = `burnnote:brute:global:${noteId}`;
  const windowSec = 72 * 60 * 60;

  if (isRedisHealthy()) {
    const current = await withRedisTimeout(async (c) => {
      const val = await c.incr(globalKey);
      if (val === 1) await c.expire(globalKey, windowSec);
      return val;
    });
    if (typeof current === 'number') {
      return {
        totalFailures: current,
        shouldAutoBurn: current >= GLOBAL_NOTE_AUTOBURN_THRESHOLD,
      };
    }
  }

  if (isPgSecurityRpcHealthy()) {
    try {
      const { data, error } = await supabaseAdmin.rpc('check_rate_limit', {
        p_key: globalKey,
        p_limit: GLOBAL_NOTE_AUTOBURN_THRESHOLD - 1,
        p_window_seconds: windowSec,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        const current = Number(data[0].current_count) || 1;
        return {
          totalFailures: current,
          shouldAutoBurn: current >= GLOBAL_NOTE_AUTOBURN_THRESHOLD,
        };
      }
    } catch {}
  }

  pruneMapIfNeeded(inMemBruteForce);
  const rec = inMemBruteForce.get(globalKey) || { count: 0, lockedUntil: Date.now() + windowSec * 1000 };
  rec.count += 1;
  inMemBruteForce.set(globalKey, rec);
  return {
    totalFailures: rec.count,
    shouldAutoBurn: rec.count >= GLOBAL_NOTE_AUTOBURN_THRESHOLD,
  };
}

export async function recordFailedBruteforceDistributed(
  noteId: string,
  ip: string
): Promise<{ locked: boolean; remainingAttempts: number }> {
  const res = await reserveBruteforceAttemptDistributed(noteId, ip);
  return { locked: res.locked, remainingAttempts: res.remainingAttempts };
}

export async function clearBruteforceLockDistributed(noteId: string, ip: string): Promise<void> {
  const ipKey = getRateLimitIpKey(ip);
  const lockKey = `burnnote:brute:${noteId}:${ipKey}`;
  inMemBruteForce.delete(lockKey);

  if (isRedisHealthy()) {
    await withRedisTimeout((c) => c.del(lockKey));
  }
  if (isSupabaseConfigured()) {
    await Promise.allSettled([
      supabaseAdmin.from('rate_limit_buckets').delete().eq('bucket_key', lockKey),
    ]);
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

// ==============================================================================
// 8. Distributed Admin Session Revocation (`jti`) & Global Kill-Switch Epoch
//    - Immediately invalidates logged-out or stolen 2h admin tokens across all instances
//    - Supports one-click "Revoke All Active Admin Sessions" emergency kill-switch
// ==============================================================================

const inMemRevokedAdminJtis = new Map<string, number>(); // jti -> expiresAtMs
let inMemAdminRevokedBeforeMs = 0;

export async function revokeAdminSessionDistributed(
  jti: string | null | undefined,
  ttlSeconds = 2 * 60 * 60 + 60
): Promise<void> {
  if (!jti || typeof jti !== 'string') return;
  const cleanJti = jti.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!cleanJti) return;

  const expiresAtMs = Date.now() + ttlSeconds * 1000;
  pruneMapIfNeeded(inMemRevokedAdminJtis, 1000);
  inMemRevokedAdminJtis.set(cleanJti, expiresAtMs);

  const tasks: PromiseLike<unknown>[] = [];
  if (isRedisHealthy()) {
    tasks.push(withRedisTimeout((c) => c.set(`burnnote:admin:revoked:${cleanJti}`, '1', { ex: ttlSeconds })));
  }
  if (isSupabaseConfigured()) {
    tasks.push(
      supabaseAdmin.from('security_state').upsert(
        {
          state_key: `admin_revoked:${cleanJti}`,
          state_value: '1',
          expires_at: new Date(expiresAtMs).toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'state_key' }
      )
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function revokeAllAdminSessionsDistributed(): Promise<number> {
  const cutoffMs = Date.now();
  inMemAdminRevokedBeforeMs = cutoffMs;

  const tasks: PromiseLike<unknown>[] = [];
  if (isRedisHealthy()) {
    tasks.push(withRedisTimeout((c) => c.set('burnnote:admin:revoked_before_ms', String(cutoffMs))));
  }
  if (isSupabaseConfigured()) {
    tasks.push(
      supabaseAdmin.from('security_state').upsert(
        {
          state_key: 'admin_revoked_before_ms',
          state_value: String(cutoffMs),
          expires_at: null,
          updated_at: new Date(cutoffMs).toISOString(),
        },
        { onConflict: 'state_key' }
      )
    );
  }
  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
  return cutoffMs;
}

export async function isAdminSessionRevokedDistributed(
  jti: string | null | undefined,
  issuedAtMs: number
): Promise<boolean> {
  const now = Date.now();
  if (inMemAdminRevokedBeforeMs > 0 && issuedAtMs < inMemAdminRevokedBeforeMs) {
    return true;
  }

  const cleanJti = jti ? jti.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  if (cleanJti) {
    const localExp = inMemRevokedAdminJtis.get(cleanJti);
    if (localExp) {
      if (now < localExp) return true;
      inMemRevokedAdminJtis.delete(cleanJti);
    }
  }

  // Tier 1: Redis (fast path for immediate revocation hit; falls through to Postgres on miss to prevent split-brain bypass)
  if (isRedisHealthy()) {
    const res = await withRedisTimeout(async (c) => {
      const [revokedJti, revokedBefore] = await Promise.all([
        cleanJti ? c.get(`burnnote:admin:revoked:${cleanJti}`) : Promise.resolve(null),
        c.get('burnnote:admin:revoked_before_ms'),
      ]);
      return { revokedJti, revokedBefore };
    });
    if (res) {
      if (res.revokedJti) {
        if (cleanJti) {
          pruneMapIfNeeded(inMemRevokedAdminJtis, 1000);
          inMemRevokedAdminJtis.set(cleanJti, now + 300_000);
        }
        return true;
      }
      const cutoff = Number(res.revokedBefore || 0);
      if (Number.isFinite(cutoff) && cutoff > 0) {
        inMemAdminRevokedBeforeMs = Math.max(inMemAdminRevokedBeforeMs, cutoff);
        if (issuedAtMs < cutoff) return true;
      }
    }
  }

  // Tier 2: Postgres `public.security_state` (authoritative durable revocation store — prevents Redis-outage split-brain bypass)
  if (isSupabaseConfigured()) {
    try {
      const keys = ['admin_revoked_before_ms'];
      if (cleanJti) keys.push(`admin_revoked:${cleanJti}`);
      const { data } = await supabaseAdmin
        .from('security_state')
        .select('state_key, state_value, expires_at')
        .in('state_key', keys);

      if (Array.isArray(data)) {
        for (const row of data as any[]) {
          const notExpired = !row.expires_at || new Date(row.expires_at).getTime() > now;
          if (!notExpired) continue;
          if (cleanJti && row.state_key === `admin_revoked:${cleanJti}`) {
            pruneMapIfNeeded(inMemRevokedAdminJtis, 1000);
            inMemRevokedAdminJtis.set(cleanJti, now + 300_000);
            return true;
          }
          if (row.state_key === 'admin_revoked_before_ms') {
            const cutoff = Number(row.state_value || 0);
            if (Number.isFinite(cutoff) && cutoff > 0) {
              inMemAdminRevokedBeforeMs = Math.max(inMemAdminRevokedBeforeMs, cutoff);
              if (issuedAtMs < cutoff) return true;
            }
          }
        }
      }
    } catch {}
  }

  return false;
}

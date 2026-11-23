import crypto from 'node:crypto';
import { isSupabaseConfigured, supabaseAdmin } from '@/lib/supabase-admin';

export type PlatformType = 'telegram' | 'x' | 'bluesky' | 'mastodon' | 'discord' | 'sandbox';

export interface AutopostItem {
  id: string;
  title: string;
  text: string;
  tags: string[];
  url: string;
  usedCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ChannelState {
  id: string;
  platform: PlatformType;
  label: string;
  target: string;
  enabled: boolean;
  cooldownHours: number;
  lastPostedAt: string | null;
  lastPostId: string | null;
  consecutiveErrors: number;
  pausedReason: string | null;
}

export interface AutoposterState {
  enabled: boolean;
  dryRun: boolean;
  lastCycleAt: string | null;
  channels: Record<string, ChannelState>;
  posts: AutopostItem[];
}

export interface HistoryEntry {
  timestamp: string;
  channel_id: string;
  platform: string;
  target: string;
  post_id: string | null;
  status: 'sent' | 'dry_run' | 'error' | 'skipped';
  external_url: string | null;
  error: string | null;
  preview: string | null;
}

interface CloudConfig {
  siteUrl: string;
  maxConsecutiveErrors: number;
  defaultDryRun: boolean;
  defaultEnabled: boolean;
  telegram: {
    botToken: string;
    adminChatId: string;
    targetChannels: string[];
    cooldownHours: number;
  };
  x: {
    apiKey: string;
    apiSecret: string;
    accessToken: string;
    accessTokenSecret: string;
    cooldownHours: number;
  };
  bluesky: {
    handle: string;
    appPassword: string;
    cooldownHours: number;
  };
  mastodon: {
    instanceUrl: string;
    accessToken: string;
    cooldownHours: number;
  };
  discord: {
    webhookUrl: string;
    cooldownHours: number;
  };
  sandboxEnabled: boolean;
}

function toNum(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toBool(v: string | undefined, fallback: boolean): boolean {
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

function toList(v: string | undefined): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getCloudAutoposterConfig(): CloudConfig {
  return {
    siteUrl: (
      process.env.PROMO_SITE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://burnnote-vault.vercel.app'
    ).replace(/\/$/, ''),
    maxConsecutiveErrors: Math.max(1, toNum(process.env.MAX_CONSECUTIVE_ERRORS, 3)),
    defaultDryRun: toBool(process.env.DRY_RUN, false),
    defaultEnabled: toBool(process.env.AUTO_START, true),
    telegram: {
      botToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
      adminChatId: (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim(),
      targetChannels: toList(process.env.TELEGRAM_TARGET_CHANNELS),
      cooldownHours: toNum(process.env.TELEGRAM_COOLDOWN_HOURS, 12),
    },
    x: {
      apiKey: (process.env.X_API_KEY || '').trim(),
      apiSecret: (process.env.X_API_SECRET || '').trim(),
      accessToken: (process.env.X_ACCESS_TOKEN || '').trim(),
      accessTokenSecret: (process.env.X_ACCESS_TOKEN_SECRET || '').trim(),
      cooldownHours: toNum(process.env.X_COOLDOWN_HOURS, 4),
    },
    bluesky: {
      handle: (process.env.BLUESKY_HANDLE || '').trim(),
      appPassword: (process.env.BLUESKY_APP_PASSWORD || '').trim(),
      cooldownHours: toNum(process.env.BLUESKY_COOLDOWN_HOURS, 4),
    },
    mastodon: {
      instanceUrl: (process.env.MASTODON_INSTANCE_URL || 'https://mastodon.social').replace(
        /\/$/,
        ''
      ),
      accessToken: (process.env.MASTODON_ACCESS_TOKEN || '').trim(),
      cooldownHours: toNum(process.env.MASTODON_COOLDOWN_HOURS, 4),
    },
    discord: {
      webhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),
      cooldownHours: toNum(process.env.DISCORD_COOLDOWN_HOURS, 12),
    },
    sandboxEnabled: toBool(process.env.SANDBOX_ENABLED, false),
  };
}

function createSeedPosts(siteUrl: string): AutopostItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'post_seed_env',
      title: 'Stop pasting .env secrets into Slack or Telegram',
      text: 'Still sending API keys, DB passwords, or .env snippets in chat history where they live forever? BurnNote encrypts your note in the browser with AES-256-GCM (the key stays in the URL #fragment, never sent to the server) and atomically destroys it after a single read.',
      tags: ['cybersecurity', 'privacy', 'devtools'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_botshield',
      title: 'Why link previews break self-destructing notes (and how we fixed it)',
      text: 'Most one-time secret links get accidentally burned by Telegram, Slack, or Discord link-preview crawlers before the recipient even clicks. BurnNote includes a Preview & Bot Shield plus client-side zero-knowledge AES-256-GCM encryption so only a real click unlocks and wipes the note.',
      tags: ['infosec', 'webdev', 'privacy'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_files',
      title: 'Share encrypted files up to 50MB that self-destruct after download',
      text: 'Need to send a confidential PDF, SSH key, or backup archive without leaving copies on cloud drives? BurnNote encrypts files up to 50MB directly in your browser before upload and deletes them permanently after the recipient downloads them.',
      tags: ['privacy', 'encryption', 'security'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_zeroknowledge',
      title: 'Zero-knowledge notes: even the server cannot read your secret',
      text: 'With BurnNote, the 256-bit encryption key is generated locally in your browser via Web Crypto API and placed in the URL hash (#key=...). Browsers never transmit URL fragments to servers—so we literally cannot read your notes even if asked.',
      tags: ['zeroknowledge', 'cryptography', 'privacy'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_qr',
      title: 'Transfer sensitive credentials from desktop to phone securely',
      text: 'Need to move a recovery phrase or temporary password from your laptop to a phone without emailing it to yourself? Create a one-time BurnNote, scan the generated QR code, read it once, and it vanishes from the database.',
      tags: ['privacy', 'opsec', 'security'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
  ];
}

function buildConfiguredChannels(cfg: CloudConfig): ChannelState[] {
  const list: ChannelState[] = [];

  if (cfg.sandboxEnabled) {
    list.push({
      id: 'sandbox:local',
      platform: 'sandbox',
      label: 'Sandbox (Test)',
      target: 'local-test',
      enabled: true,
      cooldownHours: 1,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.telegram.botToken && cfg.telegram.targetChannels.length > 0) {
    for (const target of cfg.telegram.targetChannels) {
      const cleanId = target.replace(/[^a-zA-Z0-9_-]/g, '');
      list.push({
        id: `telegram:${cleanId}`,
        platform: 'telegram',
        label: `Telegram (${target})`,
        target,
        enabled: true,
        cooldownHours: cfg.telegram.cooldownHours,
        lastPostedAt: null,
        lastPostId: null,
        consecutiveErrors: 0,
        pausedReason: null,
      });
    }
  }

  if (cfg.x.apiKey && cfg.x.apiSecret && cfg.x.accessToken && cfg.x.accessTokenSecret) {
    list.push({
      id: 'x:main',
      platform: 'x',
      label: 'X (Twitter)',
      target: 'main',
      enabled: true,
      cooldownHours: cfg.x.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.bluesky.handle && cfg.bluesky.appPassword) {
    list.push({
      id: `bluesky:${cfg.bluesky.handle}`,
      platform: 'bluesky',
      label: `Bluesky (@${cfg.bluesky.handle})`,
      target: cfg.bluesky.handle,
      enabled: true,
      cooldownHours: cfg.bluesky.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.mastodon.instanceUrl && cfg.mastodon.accessToken) {
    let host = 'mastodon.social';
    try {
      host = new URL(cfg.mastodon.instanceUrl).host;
    } catch {}
    list.push({
      id: `mastodon:${host}`,
      platform: 'mastodon',
      label: `Mastodon (${host})`,
      target: host,
      enabled: true,
      cooldownHours: cfg.mastodon.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.discord.webhookUrl) {
    list.push({
      id: 'discord:webhook',
      platform: 'discord',
      label: 'Discord Webhook',
      target: 'webhook',
      enabled: true,
      cooldownHours: cfg.discord.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  return list;
}

async function loadState(cfg: CloudConfig): Promise<AutoposterState> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured (SUPABASE_SERVICE_ROLE_KEY missing)');
  }

  const { data, error } = await supabaseAdmin
    .from('autoposter_state')
    .select('state')
    .eq('id', 'main')
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase autoposter_state load failed: ${error.message}`);
  }

  let state: AutoposterState;
  if (data?.state) {
    const parsed = data.state as Partial<AutoposterState>;
    state = {
      enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : cfg.defaultEnabled,
      dryRun: parsed.dryRun !== undefined ? Boolean(parsed.dryRun) : cfg.defaultDryRun,
      lastCycleAt: parsed.lastCycleAt || null,
      channels: parsed.channels && typeof parsed.channels === 'object' ? parsed.channels : {},
      posts: Array.isArray(parsed.posts) && parsed.posts.length > 0 ? parsed.posts : createSeedPosts(cfg.siteUrl),
    };
  } else {
    state = {
      enabled: cfg.defaultEnabled,
      dryRun: cfg.defaultDryRun,
      lastCycleAt: null,
      channels: {},
      posts: createSeedPosts(cfg.siteUrl),
    };
  }

  // Sync configured channels from env while preserving persisted timestamps & manual toggles
  const defs = buildConfiguredChannels(cfg);
  const seen = new Set<string>();
  for (const def of defs) {
    seen.add(def.id);
    const existing = state.channels[def.id];
    if (!existing) {
      state.channels[def.id] = def;
    } else {
      existing.platform = def.platform;
      existing.label = def.label;
      existing.target = def.target;
      existing.cooldownHours = def.cooldownHours;
    }
  }
  for (const [id, ch] of Object.entries(state.channels)) {
    if (!seen.has(id)) {
      ch.enabled = false;
      ch.pausedReason = ch.pausedReason || 'Removed from environment config';
    }
  }

  return state;
}

async function saveState(state: AutoposterState): Promise<void> {
  const { error } = await supabaseAdmin.from('autoposter_state').upsert({
    id: 'main',
    state,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(`Supabase autoposter_state save failed: ${error.message}`);
  }
}

async function appendHistory(entry: Omit<HistoryEntry, 'timestamp'>): Promise<void> {
  await supabaseAdmin.from('autoposter_history').insert({
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

async function readRecentHistory(limit = 10): Promise<HistoryEntry[]> {
  const { data } = await supabaseAdmin
    .from('autoposter_history')
    .select('timestamp,channel_id,platform,target,post_id,status,external_url,error,preview')
    .order('timestamp', { ascending: false })
    .limit(limit);
  return (data || []) as HistoryEntry[];
}

async function getStats24h() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabaseAdmin
    .from('autoposter_history')
    .select('timestamp,channel_id,status,error')
    .gte('timestamp', since)
    .order('timestamp', { ascending: false })
    .limit(200);

  const stats = {
    sent: 0,
    dry_run: 0,
    error: 0,
    skipped: 0,
    recentErrors: [] as Array<{ channel_id: string; error: string | null }>,
  };
  for (const row of data || []) {
    if (row.status === 'sent') stats.sent += 1;
    else if (row.status === 'dry_run') stats.dry_run += 1;
    else if (row.status === 'error') {
      stats.error += 1;
      if (stats.recentErrors.length < 3) {
        stats.recentErrors.push({ channel_id: row.channel_id, error: row.error });
      }
    } else if (row.status === 'skipped') stats.skipped += 1;
  }
  return stats;
}

// ------------------------------------------------------------------------------
// Formatting & Platform Adapters
// ------------------------------------------------------------------------------

function formatPostForPlatform(post: AutopostItem, platform: PlatformType): string {
  const url = post.url || '';
  const tags = (post.tags || [])
    .slice(0, platform === 'x' ? 2 : 3)
    .map((t) => `#${String(t).replace(/^#/, '')}`)
    .join(' ');

  if (platform === 'x' || platform === 'bluesky') {
    const limit = platform === 'x' ? 275 : 295;
    const suffix = `\n\n${url}${tags ? ` ${tags}` : ''}`;
    const maxBody = Math.max(60, limit - suffix.length);
    let body = post.text.trim();
    if (body.length > maxBody) body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    return `${body}${suffix}`.trim();
  }

  if (platform === 'mastodon') {
    const suffix = `\n\n${url}${tags ? `\n${tags}` : ''}`;
    const maxBody = Math.max(80, 480 - suffix.length);
    let body = post.text.trim();
    if (body.length > maxBody) body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    return `${body}${suffix}`.trim();
  }

  const header = post.title ? `🔥 ${post.title}\n\n` : '';
  const footer = url ? `\n\n🔗 ${url}` : '';
  return `${header}${post.text.trim()}${footer}`.trim();
}

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function buildXOAuth1Header(
  method: string,
  url: string,
  creds: CloudConfig['x']
): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: creds.accessToken,
    oauth_version: '1.0',
  };

  const paramString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join('&');

  const baseString = [method.toUpperCase(), percentEncode(url), percentEncode(paramString)].join(
    '&'
  );
  const signingKey = `${percentEncode(creds.apiSecret)}&${percentEncode(creds.accessTokenSecret)}`;
  const signature = crypto.createHmac('sha1', signingKey).update(baseString).digest('base64');

  const headerParams: Record<string, string> = { ...oauthParams, oauth_signature: signature };
  const headerValue = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k])}"`)
    .join(', ');
  return `OAuth ${headerValue}`;
}

function extractBlueskyFacets(text: string) {
  const facets: Array<Record<string, unknown>> = [];
  const encoder = new TextEncoder();

  for (const match of text.matchAll(/https?:\/\/[^\s]+/g)) {
    const uri = match[0];
    const startChar = match.index ?? 0;
    const byteStart = encoder.encode(text.slice(0, startChar)).length;
    const byteEnd = byteStart + encoder.encode(uri).length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    });
  }

  for (const match of text.matchAll(/(^|\s)(#[a-zA-Z0-9_]+)/g)) {
    const full = match[0];
    const tagToken = match[2];
    const startChar = (match.index ?? 0) + (full.length - tagToken.length);
    const byteStart = encoder.encode(text.slice(0, startChar)).length;
    const byteEnd = byteStart + encoder.encode(tagToken).length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: tagToken.slice(1) }],
    });
  }
  return facets;
}

class ApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function publishToPlatform(
  cfg: CloudConfig,
  channel: ChannelState,
  text: string
): Promise<{ externalUrl: string; preview: string }> {
  if (channel.platform === 'telegram') {
    const res = await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: channel.target, text, disable_web_page_preview: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new ApiError(
        `Telegram (${res.status}): ${data.description || res.statusText}`,
        data.error_code || res.status
      );
    }
    const msg = data.result;
    const username = msg?.chat?.username;
    return {
      externalUrl: username
        ? `https://t.me/${username}/${msg.message_id}`
        : `tg://chat/${channel.target}/${msg.message_id}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'x') {
    const endpoint = 'https://api.x.com/2/tweets';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: buildXOAuth1Header('POST', endpoint, cfg.x),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: text.slice(0, 280) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data.detail || data.title || JSON.stringify(data.errors || res.statusText);
      throw new ApiError(`X (${res.status}): ${detail}`, res.status);
    }
    const id = data?.data?.id || 'unknown';
    return { externalUrl: `https://x.com/i/web/status/${id}`, preview: text.slice(0, 140) };
  }

  if (channel.platform === 'bluesky') {
    const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: cfg.bluesky.handle, password: cfg.bluesky.appPassword }),
    });
    const session = await sessionRes.json().catch(() => ({}));
    if (!sessionRes.ok || !session.accessJwt) {
      throw new ApiError(
        `Bluesky auth (${sessionRes.status}): ${session.message || sessionRes.statusText}`,
        sessionRes.status
      );
    }
    const bodyText = text.slice(0, 300);
    const record: Record<string, unknown> = {
      $type: 'app.bsky.feed.post',
      text: bodyText,
      createdAt: new Date().toISOString(),
    };
    const facets = extractBlueskyFacets(bodyText);
    if (facets.length > 0) record.facets = facets;

    const postRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
    });
    const postData = await postRes.json().catch(() => ({}));
    if (!postRes.ok) {
      throw new ApiError(
        `Bluesky post (${postRes.status}): ${postData.message || postRes.statusText}`,
        postRes.status
      );
    }
    const rkey = String(postData.uri || '').split('/').pop() || 'post';
    return {
      externalUrl: `https://bsky.app/profile/${cfg.bluesky.handle}/post/${rkey}`,
      preview: bodyText.slice(0, 140),
    };
  }

  if (channel.platform === 'mastodon') {
    const res = await fetch(`${cfg.mastodon.instanceUrl}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.mastodon.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: text.slice(0, 500), visibility: 'public' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(`Mastodon (${res.status}): ${data.error || res.statusText}`, res.status);
    }
    return {
      externalUrl: data.url || `${cfg.mastodon.instanceUrl}/statuses/${data.id}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'discord') {
    const url = cfg.discord.webhookUrl.includes('?')
      ? `${cfg.discord.webhookUrl}&wait=true`
      : `${cfg.discord.webhookUrl}?wait=true`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text.slice(0, 2000) }),
    });
    if (!res.ok) {
      throw new ApiError(`Discord (${res.status}): ${res.statusText}`, res.status);
    }
    return { externalUrl: 'discord://webhook', preview: text.slice(0, 140) };
  }

  // Sandbox
  return { externalUrl: `sandbox://${channel.target}/${Date.now()}`, preview: text.slice(0, 140) };
}

async function sendTelegramAdmin(cfg: CloudConfig, text: string): Promise<void> {
  if (!cfg.telegram.botToken || !cfg.telegram.adminChatId) return;
  await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cfg.telegram.adminChatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
  }).catch(() => {});
}

function isCooldownReady(ch: ChannelState, nowMs: number) {
  if (!ch.lastPostedAt) return { ready: true, remainingMs: 0 };
  const last = Date.parse(ch.lastPostedAt);
  if (Number.isNaN(last)) return { ready: true, remainingMs: 0 };
  const cdMs = (ch.cooldownHours || 1) * 3600_000;
  const elapsed = nowMs - last;
  return elapsed >= cdMs ? { ready: true, remainingMs: 0 } : { ready: false, remainingMs: cdMs - elapsed };
}

function fmtDuration(ms: number): string {
  if (ms <= 0) return 'готово';
  const mins = Math.ceil(ms / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}г ${m}хв` : `${m}хв`;
}

function pickNextPost(state: AutoposterState, channel: ChannelState): AutopostItem | null {
  if (!state.posts.length) return null;
  let candidates = state.posts.filter((p) => p.id !== channel.lastPostId);
  if (candidates.length === 0) candidates = state.posts;
  candidates.sort((a, b) => {
    if ((a.usedCount || 0) !== (b.usedCount || 0)) return (a.usedCount || 0) - (b.usedCount || 0);
    const aT = a.lastUsedAt ? Date.parse(a.lastUsedAt) : 0;
    const bT = b.lastUsedAt ? Date.parse(b.lastUsedAt) : 0;
    return aT - bT;
  });
  return candidates[0];
}

// ------------------------------------------------------------------------------
// Public Entrypoints: Cron Cycle & Telegram Webhook Handler
// ------------------------------------------------------------------------------

export async function runAutoposterCycle(options: {
  trigger: 'schedule' | 'manual';
  force?: boolean;
}) {
  const cfg = getCloudAutoposterConfig();
  const state = await loadState(cfg);

  if (options.trigger === 'schedule' && !state.enabled) {
    return { skipped: true, reason: 'paused', results: [] };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  state.lastCycleAt = nowIso;

  const activeChannels = Object.values(state.channels).filter((c) => c.enabled);
  const results: Array<{
    channelId: string;
    label: string;
    status: string;
    postId?: string;
    externalUrl?: string;
    error?: string;
    reason?: string;
    autoPaused?: boolean;
  }> = [];

  for (const ch of activeChannels) {
    const cd = isCooldownReady(ch, nowMs);
    if (!options.force && !cd.ready) {
      results.push({
        channelId: ch.id,
        label: ch.label,
        status: 'skipped',
        reason: `cooldown (${fmtDuration(cd.remainingMs)})`,
      });
      continue;
    }

    const post = pickNextPost(state, ch);
    if (!post) {
      results.push({ channelId: ch.id, label: ch.label, status: 'skipped', reason: 'черга порожня' });
      continue;
    }

    const formatted = formatPostForPlatform(post, ch.platform);
    const isDryRun = state.dryRun || ch.platform === 'sandbox';

    try {
      const pub = isDryRun
        ? { externalUrl: `dry-run://${ch.platform}/${ch.target}`, preview: formatted.slice(0, 140) }
        : await publishToPlatform(cfg, ch, formatted);

      const status = isDryRun ? 'dry_run' : 'sent';
      ch.lastPostedAt = nowIso;
      ch.lastPostId = post.id;
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
      post.usedCount = (post.usedCount || 0) + 1;
      post.lastUsedAt = nowIso;

      await appendHistory({
        channel_id: ch.id,
        platform: ch.platform,
        target: ch.target,
        post_id: post.id,
        status,
        external_url: pub.externalUrl,
        error: null,
        preview: pub.preview,
      });

      results.push({
        channelId: ch.id,
        label: ch.label,
        postId: post.id,
        status,
        externalUrl: pub.externalUrl,
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      const hardLimit = e.statusCode === 401 || e.statusCode === 403 || e.statusCode === 429;
      ch.consecutiveErrors = (ch.consecutiveErrors || 0) + 1;
      let autoPaused = false;
      if (hardLimit || ch.consecutiveErrors >= cfg.maxConsecutiveErrors) {
        ch.enabled = false;
        ch.pausedReason = `Auto-paused: ${e.message}`;
        autoPaused = true;
      }

      await appendHistory({
        channel_id: ch.id,
        platform: ch.platform,
        target: ch.target,
        post_id: post.id,
        status: 'error',
        external_url: null,
        error: e.message,
        preview: formatted.slice(0, 140),
      });

      results.push({
        channelId: ch.id,
        label: ch.label,
        postId: post.id,
        status: 'error',
        error: e.message,
        autoPaused,
      });
    }
  }

  await saveState(state);

  const meaningful = results.filter((r) => r.status !== 'skipped');
  if (meaningful.length > 0 || options.trigger === 'manual') {
    const modeTag = state.dryRun ? '[DRY-RUN]' : '[LIVE 24/7]';
    const lines = [
      `📊 Звіт автопостингу ${modeTag} (${options.trigger === 'manual' ? 'ручний' : 'за розкладом'})`,
      '',
    ];
    for (const r of results) {
      if (r.status === 'sent') lines.push(`✅ ${r.label} — опубліковано\n   ${r.externalUrl || ''}`);
      else if (r.status === 'dry_run') lines.push(`🧪 ${r.label} — тест (${r.postId})`);
      else if (r.status === 'error') {
        lines.push(`❌ ${r.label} — помилка${r.autoPaused ? ' [АВТО-ПАУЗА]' : ''}: ${r.error}`);
      } else lines.push(`⏭ ${r.label} — пропущено (${r.reason})`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
  }

  return { skipped: false, results };
}

export async function handleTelegramWebhookUpdate(update: Record<string, unknown>) {
  const cfg = getCloudAutoposterConfig();
  const msg = update.message as
    | { chat?: { id?: number | string }; text?: string }
    | undefined;
  if (!msg?.chat?.id) return { handled: false };

  // Strict Admin-Only Guard
  if (!cfg.telegram.adminChatId || String(msg.chat.id) !== cfg.telegram.adminChatId) {
    return { authorized: false };
  }

  const rawText = String(msg.text || '').trim();
  if (!rawText) return { authorized: true, handled: false };

  const state = await loadState(cfg);
  const [cmdToken, ...rest] = rawText.split(/\s+/);
  const cmd = cmdToken.split('@')[0].toLowerCase();
  const argsText = rawText.slice(cmdToken.length).trim();

  if (cmd === '/start' || cmd === '/help') {
    await sendTelegramAdmin(
      cfg,
      [
        '☁️ BurnNote Autoposter (24/7 Vercel + Supabase)',
        '',
        '/status — стан, лічильники за 24г, помилки',
        '/pause — поставити на паузу',
        '/resume — відновити автопостинг',
        '/run_now — запустити цикл зараз (або /run_now force)',
        '/queue — черга постів і майданчиків',
        '/channels — список каналів та cooldown',
        '/toggle <channel_id> — увімкнути/вимкнути канал',
        '/add_post <текст> — додати пост у чергу',
        '/history — останні 10 записів журналу',
        '/dryrun on|off — тестовий / бойовий режим',
        '',
        '💡 Будь-яке звичайне повідомлення автоматично додається як нова ідея в чергу.',
      ].join('\n')
    );
    return { authorized: true, command: cmd };
  }

  if (cmd === '/status') {
    const stats = await getStats24h();
    const channels = Object.values(state.channels);
    const activeCount = channels.filter((c) => c.enabled).length;
    const lines = [
      '☁️ Стан BurnNote Autoposter (24/7 Cloud)',
      `• Автопостинг: ${state.enabled ? '🟢 АКТИВНИЙ' : '⏸ НА ПАУЗІ'}`,
      `• Режим: ${state.dryRun ? '🧪 DRY-RUN' : '🚀 LIVE'}`,
      `• Активних каналів: ${activeCount} / ${channels.length}`,
      `• Постів у черзі: ${state.posts.length}`,
      `• Останній цикл: ${state.lastCycleAt ? new Date(state.lastCycleAt).toLocaleString('uk-UA') : 'ще не було'}`,
      '',
      '📊 За останні 24 години:',
      `• Опубліковано (LIVE): ${stats.sent}`,
      `• Тестових (DRY-RUN): ${stats.dry_run}`,
      `• Помилок: ${stats.error}`,
    ];
    if (stats.recentErrors.length > 0) {
      lines.push('', '⚠️ Останні помилки:');
      for (const e of stats.recentErrors) lines.push(`• [${e.channel_id}] ${e.error}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/pause') {
    state.enabled = false;
    await saveState(state);
    await sendTelegramAdmin(cfg, '⏸ Автопостинг поставлено на паузу. Відновити: /resume');
    return { authorized: true, command: cmd };
  }

  if (cmd === '/resume') {
    state.enabled = true;
    await saveState(state);
    await sendTelegramAdmin(
      cfg,
      `▶️ Автопостинг відновлено! Режим: ${state.dryRun ? 'DRY-RUN' : 'LIVE 24/7'}.`
    );
    return { authorized: true, command: cmd };
  }

  if (cmd === '/run_now') {
    const force = rest[0]?.toLowerCase() === 'force';
    await sendTelegramAdmin(
      cfg,
      force ? '🚀 Запускаю примусовий цикл...' : '🚀 Запускаю цикл публікації зараз...'
    );
    await runAutoposterCycle({ trigger: 'manual', force });
    return { authorized: true, command: cmd };
  }

  if (cmd === '/channels' || cmd === '/queue') {
    const nowMs = Date.now();
    const lines: string[] = [];
    if (cmd === '/queue') {
      lines.push(`🗂 Черга постів (${state.posts.length}):`);
      state.posts.slice(0, 8).forEach((p, idx) => {
        lines.push(`${idx + 1}. [${p.id}] (разів: ${p.usedCount || 0}) — ${p.title}`);
      });
      lines.push('');
    }
    lines.push(`📢 Майданчики (${Object.keys(state.channels).length}):`);
    for (const ch of Object.values(state.channels)) {
      const cd = isCooldownReady(ch, nowMs);
      const icon = ch.enabled ? '🟢' : '⏸';
      const cdText = cd.ready ? 'готовий' : `чекати ${fmtDuration(cd.remainingMs)}`;
      const pauseNote = ch.pausedReason ? ` — ${ch.pausedReason}` : '';
      lines.push(`${icon} ${ch.label} (${ch.id}) | ${ch.cooldownHours}г | ${cdText}${pauseNote}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/toggle') {
    const id = rest[0];
    const ch = id ? state.channels[id] : null;
    if (!ch) {
      await sendTelegramAdmin(cfg, 'Використання: /toggle <channel_id>\nСписок: /channels');
      return { authorized: true, command: cmd };
    }
    ch.enabled = !ch.enabled;
    if (ch.enabled) {
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
    }
    await saveState(state);
    await sendTelegramAdmin(cfg, `${ch.enabled ? '✅ Увімкнено' : '⏸ Вимкнено'}: ${ch.label}`);
    return { authorized: true, command: cmd };
  }

  if (cmd === '/dryrun') {
    const mode = (rest[0] || '').toLowerCase();
    if (mode === 'on' || mode === 'true') {
      state.dryRun = true;
      await saveState(state);
      await sendTelegramAdmin(cfg, '🧪 DRY-RUN увімкнено.');
    } else if (mode === 'off' || mode === 'false') {
      state.dryRun = false;
      await saveState(state);
      await sendTelegramAdmin(cfg, '🟢 DRY-RUN вимкнено — бойовий режим LIVE 24/7!');
    } else {
      await sendTelegramAdmin(
        cfg,
        `Поточний режим: ${state.dryRun ? 'DRY-RUN' : 'LIVE'}\nЗмінити: /dryrun on або /dryrun off`
      );
    }
    return { authorized: true, command: cmd };
  }

  if (cmd === '/history') {
    const items = await readRecentHistory(10);
    if (!items.length) {
      await sendTelegramAdmin(cfg, '📜 Журнал публікацій поки порожній.');
      return { authorized: true, command: cmd };
    }
    const lines = ['📜 Останні 10 записів:'];
    for (const item of items) {
      const icon =
        item.status === 'sent' ? '✅' : item.status === 'dry_run' ? '🧪' : item.status === 'error' ? '❌' : '⏭';
      const detail = item.error ? `Помилка: ${item.error}` : item.external_url || item.post_id || '';
      lines.push(`${icon} [${item.channel_id}] ${item.status} — ${detail}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/add_post' || !rawText.startsWith('/')) {
    const text = cmd === '/add_post' ? argsText : rawText;
    if (!text) {
      await sendTelegramAdmin(cfg, 'Надішли текст: /add_post Ваш промо-текст');
      return { authorized: true, command: cmd };
    }
    const post: AutopostItem = {
      id: `post_${crypto.randomBytes(4).toString('hex')}`,
      title: text.slice(0, 80),
      text,
      tags: ['privacy', 'security', 'burnnote'],
      url: cfg.siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.posts.unshift(post);
    await saveState(state);
    await sendTelegramAdmin(
      cfg,
      `💡 Додано в чергу (${post.id})!\n"${post.text.slice(0, 180)}"\nУсього в черзі: ${state.posts.length}`
    );
    return { authorized: true, command: 'add_post', postId: post.id };
  }

  await sendTelegramAdmin(cfg, `Невідома команда: ${cmd}\nСписок команд: /help`);
  return { authorized: true, command: 'unknown' };
}

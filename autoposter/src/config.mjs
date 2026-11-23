import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const AUTOPOSTER_ROOT = path.resolve(__dirname, '..');
export const WORKSPACE_ROOT = path.resolve(AUTOPOSTER_ROOT, '..');

/**
 * Minimal zero-dependency .env parser.
 * Does not override variables already set in process.env.
 */
export function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

function toBool(val, fallback = false) {
  if (val === undefined || val === null || val === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(val).trim().toLowerCase());
}

function toNumber(val, fallback) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toList(val) {
  if (!val) return [];
  return String(val)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadConfig(envOverrides = null) {
  if (!envOverrides) {
    // Load autoposter/.env first, then workspace root .env as fallback
    loadEnvFile(path.join(AUTOPOSTER_ROOT, '.env'));
    loadEnvFile(path.join(WORKSPACE_ROOT, '.env'));
  }
  const env = envOverrides ? { ...process.env, ...envOverrides } : process.env;

  const approvalModeRaw = String(env.APPROVAL_MODE || 'risky').trim().toLowerCase();
  const approvalMode = ['none', 'risky', 'all'].includes(approvalModeRaw)
    ? approvalModeRaw
    : 'risky';

  return {
    dataDir: env.AUTOPOSTER_DATA_DIR || path.join(AUTOPOSTER_ROOT, 'data'),
    siteUrl: (env.PROMO_SITE_URL || env.NEXT_PUBLIC_APP_URL || 'https://burnnote-vault.vercel.app').replace(/\/$/, ''),

    telegram: {
      botToken: (env.TELEGRAM_BOT_TOKEN || '').trim(),
      adminChatId: (env.TELEGRAM_ADMIN_CHAT_ID || '').trim(),
      targetChannels: toList(env.TELEGRAM_TARGET_CHANNELS),
      cooldownHours: toNumber(env.TELEGRAM_COOLDOWN_HOURS, 12),
    },

    scheduler: {
      intervalMinutes: Math.max(1, toNumber(env.SCHEDULER_INTERVAL_MINUTES, 60)),
      jitterMinutes: toNumber(env.SCHEDULER_JITTER_MINUTES, 8),
      autoStart: toBool(env.AUTO_START, false),
      dryRun: toBool(env.DRY_RUN, true),
      approvalMode,
      maxConsecutiveErrors: Math.max(1, toNumber(env.MAX_CONSECUTIVE_ERRORS, 3)),
    },

    ollama: {
      enabled: toBool(env.OLLAMA_ENABLED, true),
      url: (env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, ''),
      model: (env.OLLAMA_MODEL || 'gemma2:9b').trim(),
      timeoutMs: Math.max(5000, toNumber(env.OLLAMA_TIMEOUT_MS, 45000)),
    },

    platforms: {
      sandbox: {
        enabled: toBool(env.SANDBOX_ENABLED, true),
        cooldownHours: toNumber(env.SANDBOX_COOLDOWN_HOURS, 1),
      },
      x: {
        apiKey: (env.X_API_KEY || '').trim(),
        apiSecret: (env.X_API_SECRET || '').trim(),
        accessToken: (env.X_ACCESS_TOKEN || '').trim(),
        accessTokenSecret: (env.X_ACCESS_TOKEN_SECRET || '').trim(),
        cooldownHours: toNumber(env.X_COOLDOWN_HOURS, 4),
      },
      bluesky: {
        handle: (env.BLUESKY_HANDLE || '').trim(),
        appPassword: (env.BLUESKY_APP_PASSWORD || '').trim(),
        cooldownHours: toNumber(env.BLUESKY_COOLDOWN_HOURS, 4),
      },
      mastodon: {
        instanceUrl: (env.MASTODON_INSTANCE_URL || 'https://mastodon.social').replace(/\/$/, ''),
        accessToken: (env.MASTODON_ACCESS_TOKEN || '').trim(),
        cooldownHours: toNumber(env.MASTODON_COOLDOWN_HOURS, 4),
      },
      reddit: {
        clientId: (env.REDDIT_CLIENT_ID || '').trim(),
        clientSecret: (env.REDDIT_CLIENT_SECRET || '').trim(),
        username: (env.REDDIT_USERNAME || '').trim(),
        password: (env.REDDIT_PASSWORD || '').trim(),
        userAgent: (env.REDDIT_USER_AGENT || 'BurnNoteAutoposter/1.0').trim(),
        subreddits: toList(env.REDDIT_SUBREDDITS),
        cooldownHours: toNumber(env.REDDIT_COOLDOWN_HOURS, 24),
      },
      discord: {
        webhookUrl: (env.DISCORD_WEBHOOK_URL || '').trim(),
        cooldownHours: toNumber(env.DISCORD_COOLDOWN_HOURS, 12),
      },
    },
  };
}

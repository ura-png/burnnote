import { SandboxAdapter } from './sandbox.mjs';
import { TelegramChannelAdapter } from './telegram.mjs';
import { XAdapter } from './x.mjs';
import { BlueskyAdapter } from './bluesky.mjs';
import { MastodonAdapter } from './mastodon.mjs';
import { RedditAdapter } from './reddit.mjs';
import { DiscordWebhookAdapter } from './discord.mjs';

/**
 * Builds all configured adapters & channel definitions from config.
 */
export function buildChannelRegistry(config, fetchImpl = fetch) {
  const adapters = new Map();
  const channelDefs = [];

  // 1. Sandbox channel (always safe for testing)
  if (config.platforms.sandbox.enabled) {
    const sandbox = new SandboxAdapter();
    adapters.set('sandbox', sandbox);
    channelDefs.push({
      id: 'sandbox:local',
      platform: 'sandbox',
      label: 'Sandbox (Test)',
      target: 'local-test',
      cooldownHours: config.platforms.sandbox.cooldownHours,
      risky: false,
      enabled: true,
    });
  }

  // 2. Telegram target channels/groups
  if (config.telegram.botToken && config.telegram.targetChannels.length > 0) {
    adapters.set('telegram', new TelegramChannelAdapter(config.telegram.botToken, fetchImpl));
    for (const target of config.telegram.targetChannels) {
      const cleanId = target.replace(/[^a-zA-Z0-9_-]/g, '');
      channelDefs.push({
        id: `telegram:${cleanId}`,
        platform: 'telegram',
        label: `Telegram (${target})`,
        target,
        cooldownHours: config.telegram.cooldownHours,
        risky: false,
        enabled: true,
      });
    }
  }

  // 3. X (Twitter)
  const x = config.platforms.x;
  if (x.apiKey && x.apiSecret && x.accessToken && x.accessTokenSecret) {
    adapters.set('x', new XAdapter(x, fetchImpl));
    channelDefs.push({
      id: 'x:main',
      platform: 'x',
      label: 'X (Twitter)',
      target: 'main',
      cooldownHours: x.cooldownHours,
      risky: false,
      enabled: true,
    });
  }

  // 4. Bluesky
  const bsky = config.platforms.bluesky;
  if (bsky.handle && bsky.appPassword) {
    adapters.set('bluesky', new BlueskyAdapter(bsky, fetchImpl));
    channelDefs.push({
      id: `bluesky:${bsky.handle}`,
      platform: 'bluesky',
      label: `Bluesky (@${bsky.handle})`,
      target: bsky.handle,
      cooldownHours: bsky.cooldownHours,
      risky: false,
      enabled: true,
    });
  }

  // 5. Mastodon
  const masto = config.platforms.mastodon;
  if (masto.instanceUrl && masto.accessToken) {
    adapters.set('mastodon', new MastodonAdapter(masto, fetchImpl));
    const host = new URL(masto.instanceUrl).host;
    channelDefs.push({
      id: `mastodon:${host}`,
      platform: 'mastodon',
      label: `Mastodon (${host})`,
      target: host,
      cooldownHours: masto.cooldownHours,
      risky: false,
      enabled: true,
    });
  }

  // 6. Reddit (marked risky: true by default so APPROVAL_MODE=risky confirms before posting)
  const reddit = config.platforms.reddit;
  if (
    reddit.clientId &&
    reddit.clientSecret &&
    reddit.username &&
    reddit.password &&
    reddit.subreddits.length > 0
  ) {
    adapters.set('reddit', new RedditAdapter(reddit, fetchImpl));
    for (const sub of reddit.subreddits) {
      const cleanSub = sub.replace(/^r\//i, '');
      channelDefs.push({
        id: `reddit:${cleanSub}`,
        platform: 'reddit',
        label: `Reddit (r/${cleanSub})`,
        target: cleanSub,
        cooldownHours: reddit.cooldownHours,
        risky: true,
        enabled: true,
      });
    }
  }

  // 7. Discord Webhook
  const discord = config.platforms.discord;
  if (discord.webhookUrl) {
    adapters.set('discord', new DiscordWebhookAdapter(discord.webhookUrl, fetchImpl));
    channelDefs.push({
      id: 'discord:webhook',
      platform: 'discord',
      label: 'Discord Webhook',
      target: 'webhook',
      cooldownHours: discord.cooldownHours,
      risky: false,
      enabled: true,
    });
  }

  return { adapters, channelDefs };
}

export function isRateLimitOrBanError(err) {
  const code = Number(err?.statusCode || 0);
  if (code === 401 || code === 403 || code === 429) return true;
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('ratelimit') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('forbidden') ||
    msg.includes('banned') ||
    msg.includes('suspended')
  );
}

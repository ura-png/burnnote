import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { loadConfig } from '../src/config.mjs';
import { StateStore } from '../src/store.mjs';
import { buildChannelRegistry } from '../src/adapters/index.mjs';
import { AutopostScheduler } from '../src/scheduler.mjs';
import { TelegramControlBot } from '../src/bot.mjs';
import { buildOAuth1Header } from '../src/adapters/x.mjs';

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'burnnote-autoposter-test-'));
}

function createMockFetch(sentMessages) {
  return async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : {};
    if (String(url).includes('/sendMessage')) {
      sentMessages.push(body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          result: { message_id: sentMessages.length, chat: { id: body.chat_id } },
        }),
      };
    }
    if (String(url).includes('/answerCallbackQuery')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, result: true }) };
    }
    return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
  };
}

test('Admin-only security: blocks unauthorized chat IDs and accepts admin chat ID', async () => {
  const dir = createTempDir();
  const sent = [];
  const mockFetch = createMockFetch(sent);

  const config = loadConfig({
    AUTOPOSTER_DATA_DIR: dir,
    TELEGRAM_BOT_TOKEN: 'test-token',
    TELEGRAM_ADMIN_CHAT_ID: '777000',
    OLLAMA_ENABLED: 'false',
    DRY_RUN: 'true',
  });
  const store = new StateStore(dir, config);
  const { adapters, channelDefs } = buildChannelRegistry(config, mockFetch);
  store.syncChannels(channelDefs);

  const bot = new TelegramControlBot({ config, store, fetchImpl: mockFetch });
  const scheduler = new AutopostScheduler({
    config,
    store,
    adapters,
    notifier: bot,
    fetchImpl: mockFetch,
  });
  bot.attachScheduler(scheduler);

  // Stranger tries /pause and /run_now -> must be rejected with 0 replies
  const r1 = await bot.handleUpdate({
    message: { chat: { id: 999999 }, from: { username: 'hacker' }, text: '/run_now' },
  });
  assert.equal(r1.authorized, false);
  assert.equal(sent.length, 0);

  // Admin sends /status -> accepted
  const r2 = await bot.handleUpdate({
    message: { chat: { id: 777000 }, from: { username: 'owner' }, text: '/status' },
  });
  assert.equal(r2.authorized, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /Стан BurnNote Autoposter/);
});

test('Commands /pause, /resume, /add_post, plain text idea, /queue, /run_now & cooldown', async () => {
  const dir = createTempDir();
  const sent = [];
  const mockFetch = createMockFetch(sent);

  const config = loadConfig({
    AUTOPOSTER_DATA_DIR: dir,
    TELEGRAM_BOT_TOKEN: 'test-token',
    TELEGRAM_ADMIN_CHAT_ID: '12345',
    OLLAMA_ENABLED: 'false',
    DRY_RUN: 'true',
    SANDBOX_ENABLED: 'true',
    SANDBOX_COOLDOWN_HOURS: '12',
  });
  const store = new StateStore(dir, config);
  const { adapters, channelDefs } = buildChannelRegistry(config, mockFetch);
  store.syncChannels(channelDefs);

  const bot = new TelegramControlBot({ config, store, fetchImpl: mockFetch });
  const scheduler = new AutopostScheduler({
    config,
    store,
    adapters,
    notifier: bot,
    fetchImpl: mockFetch,
  });
  bot.attachScheduler(scheduler);

  // Resume & Pause
  await bot.handleUpdate({ message: { chat: { id: 12345 }, text: '/resume' } });
  assert.equal(store.state.enabled, true);
  await bot.handleUpdate({ message: { chat: { id: 12345 }, text: '/pause' } });
  assert.equal(store.state.enabled, false);

  // Add post via /add_post and plain text
  const initialCount = store.state.posts.length;
  await bot.handleUpdate({
    message: { chat: { id: 12345 }, text: '/add_post New zero-knowledge promo idea!' },
  });
  await bot.handleUpdate({
    message: { chat: { id: 12345 }, text: 'Another direct idea message for BurnNote' },
  });
  assert.equal(store.state.posts.length, initialCount + 2);

  // First /run_now publishes to sandbox in dry-run
  await bot.handleUpdate({ message: { chat: { id: 12345 }, text: '/run_now' } });
  const history1 = store.readHistory(10);
  assert.equal(history1.length, 1);
  assert.equal(history1[0].status, 'dry_run');
  const firstPostId = history1[0].postId;

  // Immediate second /run_now respects 12h cooldown -> skipped
  const secondCycle = await scheduler.runCycle({ trigger: 'manual', force: false });
  assert.equal(secondCycle.results[0].status, 'skipped');
  assert.match(secondCycle.results[0].reason, /cooldown/);

  // Force run bypasses cooldown and rotates to a DIFFERENT post (no duplicate back-to-back)
  const forcedCycle = await scheduler.runCycle({ trigger: 'manual', force: true });
  assert.equal(forcedCycle.results[0].status, 'dry_run');
  assert.notEqual(forcedCycle.results[0].postId, firstPostId);
});

test('Circuit breaker auto-pauses channel on 429 rate-limit error', async () => {
  const dir = createTempDir();
  const sent = [];
  const mockFetch = createMockFetch(sent);

  const config = loadConfig({
    AUTOPOSTER_DATA_DIR: dir,
    TELEGRAM_BOT_TOKEN: 'test-token',
    TELEGRAM_ADMIN_CHAT_ID: '12345',
    OLLAMA_ENABLED: 'false',
    DRY_RUN: 'false',
    APPROVAL_MODE: 'none',
    SANDBOX_ENABLED: 'false',
  });
  const store = new StateStore(dir, config);

  const failingAdapter = {
    platform: 'x',
    async publish() {
      const err = new Error('X API error (429): Too Many Requests');
      err.statusCode = 429;
      throw err;
    },
  };
  const adapters = new Map([['x', failingAdapter]]);
  store.syncChannels([
    {
      id: 'x:main',
      platform: 'x',
      label: 'X (Twitter)',
      target: 'main',
      cooldownHours: 4,
      risky: false,
      enabled: true,
    },
  ]);

  const bot = new TelegramControlBot({ config, store, fetchImpl: mockFetch });
  const scheduler = new AutopostScheduler({
    config,
    store,
    adapters,
    notifier: bot,
    fetchImpl: mockFetch,
  });

  const cycle = await scheduler.runCycle({ trigger: 'manual' });
  assert.equal(cycle.results[0].status, 'error');
  assert.equal(cycle.results[0].autoPaused, true);
  assert.equal(store.state.channels['x:main'].enabled, false);
  assert.match(store.state.channels['x:main'].pausedReason, /429/);
});

test('Approval workflow: risky channel sends inline buttons and approves on callback', async () => {
  const dir = createTempDir();
  const sent = [];
  const mockFetch = createMockFetch(sent);

  const config = loadConfig({
    AUTOPOSTER_DATA_DIR: dir,
    TELEGRAM_BOT_TOKEN: 'test-token',
    TELEGRAM_ADMIN_CHAT_ID: '12345',
    OLLAMA_ENABLED: 'false',
    DRY_RUN: 'false',
    APPROVAL_MODE: 'risky',
    SANDBOX_ENABLED: 'false',
  });
  const store = new StateStore(dir, config);

  let publishedPayload = null;
  const mockRedditAdapter = {
    platform: 'reddit',
    async publish(payload) {
      publishedPayload = payload;
      return {
        ok: true,
        externalId: 't3_abc123',
        externalUrl: 'https://reddit.com/r/SideProject/comments/abc123',
        preview: payload.text.slice(0, 100),
      };
    },
  };
  const adapters = new Map([['reddit', mockRedditAdapter]]);
  store.syncChannels([
    {
      id: 'reddit:SideProject',
      platform: 'reddit',
      label: 'Reddit (r/SideProject)',
      target: 'SideProject',
      cooldownHours: 24,
      risky: true,
      enabled: true,
    },
  ]);

  const bot = new TelegramControlBot({ config, store, fetchImpl: mockFetch });
  const scheduler = new AutopostScheduler({
    config,
    store,
    adapters,
    notifier: bot,
    fetchImpl: mockFetch,
  });
  bot.attachScheduler(scheduler);

  const cycle = await scheduler.runCycle({ trigger: 'manual' });
  assert.equal(cycle.results[0].status, 'pending_approval');
  assert.equal(publishedPayload, null);

  const draftId = cycle.results[0].draftId;
  // Verify approval card was sent with inline keyboard
  const card = sent.find((m) => m.reply_markup?.inline_keyboard);
  assert.ok(card, 'Expected Telegram inline approval card');

  // Admin clicks "Approve" button
  await bot.handleUpdate({
    callback_query: {
      id: 'cb_1',
      from: { id: 12345 },
      message: { chat: { id: 12345 } },
      data: `approve:${draftId}`,
    },
  });

  assert.ok(publishedPayload, 'Expected Reddit adapter to publish after approval');
  assert.equal(publishedPayload.target, 'SideProject');
  const history = store.readHistory(5);
  assert.equal(history.at(-1).status, 'sent');
});

test('X OAuth 1.0a header builder outputs RFC 5849 fields', () => {
  const header = buildOAuth1Header({
    method: 'POST',
    url: 'https://api.x.com/2/tweets',
    apiKey: 'ck',
    apiSecret: 'cs',
    accessToken: 'at',
    accessTokenSecret: 'as',
  });
  assert.ok(header.startsWith('OAuth '));
  assert.match(header, /oauth_consumer_key="ck"/);
  assert.match(header, /oauth_signature_method="HMAC-SHA1"/);
  assert.match(header, /oauth_signature="[^"]+"/);
});

import fs from 'node:fs';
import path from 'node:path';
import { AUTOPOSTER_ROOT, loadConfig } from './config.mjs';
import { StateStore } from './store.mjs';
import { buildChannelRegistry } from './adapters/index.mjs';
import { AutopostScheduler } from './scheduler.mjs';
import { TelegramControlBot } from './bot.mjs';

async function waitForAdminPairing(botToken) {
  console.log('[pair] Waiting for you to press Start in your Telegram bot...');
  let offset = 0;
  while (true) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset, timeout: 25 }),
        signal: AbortSignal.timeout(35_000),
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok && Array.isArray(data.result)) {
        for (const u of data.result) {
          offset = Math.max(offset, u.update_id + 1);
          const chatId = u?.message?.chat?.id;
          if (chatId) {
            // Acknowledge this update so it isn't reprocessed later
            await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ offset, timeout: 0 }),
            }).catch(() => {});

            const envPath = path.join(AUTOPOSTER_ROOT, '.env');
            if (fs.existsSync(envPath)) {
              let content = fs.readFileSync(envPath, 'utf8');
              if (/^TELEGRAM_ADMIN_CHAT_ID=/m.test(content)) {
                content = content.replace(/^TELEGRAM_ADMIN_CHAT_ID=.*$/m, `TELEGRAM_ADMIN_CHAT_ID=${chatId}`);
              } else {
                content += `\nTELEGRAM_ADMIN_CHAT_ID=${chatId}\n`;
              }
              fs.writeFileSync(envPath, content, 'utf8');
            }
            console.log(`[pair] Paired admin chat_id=${chatId} and saved to autoposter/.env`);
            return String(chatId);
          }
        }
      }
    } catch (err) {
      console.error('[pair] Transient network error, retrying in 3s:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const runOnce = args.has('--once');
  const force = args.has('--force');
  const pairOnce = args.has('--pair-once');

  const config = loadConfig();

  if (pairOnce && config.telegram.botToken && (!config.telegram.adminChatId || config.telegram.adminChatId === '123456789')) {
    config.telegram.adminChatId = await waitForAdminPairing(config.telegram.botToken);
  }
  const store = new StateStore(config.dataDir, config);
  const { adapters, channelDefs } = buildChannelRegistry(config);
  store.syncChannels(channelDefs);

  const bot = new TelegramControlBot({ config, store });
  const scheduler = new AutopostScheduler({
    config,
    store,
    adapters,
    notifier: bot,
  });
  bot.attachScheduler(scheduler);

  console.log('===============================================');
  console.log(' BurnNote Autoposter');
  console.log(` Site: ${config.siteUrl}`);
  console.log(` Mode: ${store.state.dryRun ? 'DRY-RUN (safe sandbox)' : 'LIVE'}`);
  console.log(` Auto-posting: ${store.state.enabled ? 'ACTIVE' : 'PAUSED'}`);
  console.log(` Channels configured: ${channelDefs.map((c) => c.id).join(', ') || 'none'}`);
  console.log(` Ollama LLM: ${config.ollama.enabled ? `${config.ollama.model} @ ${config.ollama.url}` : 'disabled'}`);
  console.log('===============================================');

  // CLI one-shot mode (useful for n8n Execute Command node or external cron)
  if (runOnce) {
    const result = await scheduler.runCycle({ trigger: 'manual', force });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (!config.telegram.botToken || !config.telegram.adminChatId) {
    console.error('\n[ERROR] Missing TELEGRAM_BOT_TOKEN or TELEGRAM_ADMIN_CHAT_ID.');
    console.error('1. Copy autoposter/.env.example -> autoposter/.env');
    console.error('2. Create a bot via @BotFather (/newbot) and paste TELEGRAM_BOT_TOKEN');
    console.error('3. Get your numeric chat ID via @userinfobot and paste TELEGRAM_ADMIN_CHAT_ID');
    console.error('4. Run again: npm run autoposter:start\n');
    console.error('Tip: You can still run a local sandbox cycle right now with:');
    console.error('     node autoposter/src/index.mjs --once\n');
    process.exit(1);
  }

  scheduler.start();

  // Send boot notification to admin
  await bot
    .sendAdminMessage(
      [
        '🤖 BurnNote Autoposter запущено!',
        `• Статус: ${store.state.enabled ? '🟢 Активний' : '⏸ На паузі (/resume щоб запустити)'}`,
        `• Режим: ${store.state.dryRun ? '🧪 DRY-RUN (тест)' : '🚀 LIVE'}`,
        `• Канали (${channelDefs.length}): ${channelDefs.map((c) => c.label).join(', ')}`,
        'Натисни /status або /help для керування.',
      ].join('\n')
    )
    .catch((err) => console.error('[bot] Startup notice failed:', err.message));

  const shutdown = () => {
    console.log('\n[autoposter] Shutting down gracefully...');
    scheduler.stop();
    bot.stopPolling();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await bot.startPolling();
}

main().catch((err) => {
  console.error('[autoposter] Fatal error:', err);
  process.exit(1);
});

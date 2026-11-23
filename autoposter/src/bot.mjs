import fs from 'node:fs';
import path from 'node:path';
import { AUTOPOSTER_ROOT } from './config.mjs';
import { TelegramChannelAdapter } from './adapters/telegram.mjs';
import { checkOllamaHealth } from './llm.mjs';
import { formatDuration, isCooldownElapsed } from './scheduler.mjs';

export class TelegramControlBot {
  constructor({ config, store, scheduler = null, fetchImpl = fetch }) {
    this.config = config;
    this.store = store;
    this.scheduler = scheduler;
    this.fetchImpl = fetchImpl;
    this.botToken = config.telegram.botToken;
    this.adminChatId = String(config.telegram.adminChatId || '').trim();
    this._offset = 0;
    this._polling = false;
    this._abortController = null;
  }

  attachScheduler(scheduler) {
    this.scheduler = scheduler;
  }

  isAuthorized(chatId) {
    if (!this.adminChatId) return false;
    return String(chatId) === this.adminChatId;
  }

  async _api(method, payload = {}, signal = undefined) {
    if (!this.botToken) {
      throw new Error('TELEGRAM_BOT_TOKEN is missing');
    }
    const url = `https://api.telegram.org/bot${this.botToken}/${method}`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(`Telegram ${method} failed (${res.status}): ${data.description || res.statusText}`);
    }
    return data.result;
  }

  async sendAdminMessage(text, extra = {}) {
    if (!this.botToken || !this.adminChatId) {
      console.log('[bot:console-fallback]', text);
      return null;
    }
    // Telegram max message length is 4096 chars
    const safeText = String(text).slice(0, 4000);
    return this._api('sendMessage', {
      chat_id: this.adminChatId,
      text: safeText,
      disable_web_page_preview: true,
      ...extra,
    });
  }

  async startPolling() {
    if (!this.botToken || !this.adminChatId) {
      throw new Error('TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID must be set in autoposter/.env');
    }
    this._polling = true;
    console.log('[bot] Telegram control bot started (long polling, admin-only).');

    // Register bot command menu in Telegram UI (best-effort)
    this._api('setMyCommands', {
      commands: [
        { command: 'status', description: 'Стан автопостингу, лічильники за 24г, помилки' },
        { command: 'pause', description: 'Поставити автопостинг на паузу' },
        { command: 'resume', description: 'Відновити автопостинг' },
        { command: 'run_now', description: 'Запустити один цикл публікації зараз' },
        { command: 'queue', description: 'Черга постів і стан майданчиків' },
        { command: 'channels', description: 'Список каналів та кулдаунів' },
        { command: 'add_post', description: 'Додати новий промо-текст у чергу' },
        { command: 'history', description: 'Останні 10 записів логу публікацій' },
        { command: 'dryrun', description: 'Перемкнути тестовий режим (on/off)' },
        { command: 'help', description: 'Список усіх команд' },
      ],
    }).catch(() => {});

    while (this._polling) {
      this._abortController = new AbortController();
      try {
        const updates = await this._api(
          'getUpdates',
          {
            offset: this._offset,
            timeout: 25,
            allowed_updates: ['message', 'callback_query'],
          },
          this._abortController.signal
        );
        for (const update of updates) {
          this._offset = Math.max(this._offset, update.update_id + 1);
          await this.handleUpdate(update);
        }
      } catch (err) {
        if (!this._polling) break;
        console.error('[bot] Polling error:', err.message);
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  stopPolling() {
    this._polling = false;
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
  }

  async handleUpdate(update) {
    if (update.callback_query) {
      return this._handleCallback(update.callback_query);
    }
    if (update.message) {
      return this._handleMessage(update.message);
    }
    return { handled: false };
  }

  async _handleCallback(cb) {
    const chatId = cb?.message?.chat?.id ?? cb?.from?.id;
    if (!this.isAuthorized(chatId)) {
      console.warn(`[security] Ignored unauthorized callback from chat_id=${chatId}`);
      return { authorized: false };
    }

    const data = String(cb.data || '');
    const [action, draftId] = data.split(':');

    try {
      if (action === 'approve') {
        const res = await this.scheduler.approveDraft(draftId);
        await this._api('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: res.ok ? 'Опубліковано!' : `Помилка: ${res.error || res.result?.error}`,
        }).catch(() => {});
        if (res.ok) {
          await this.sendAdminMessage(
            `✅ Опубліковано в ${res.result.label}\n${res.result.externalUrl || ''}`
          );
        } else {
          await this.sendAdminMessage(
            `❌ Помилка публікації: ${res.error || res.result?.error}`
          );
        }
      } else if (action === 'skip') {
        const res = this.scheduler.skipDraft(draftId);
        await this._api('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: res.ok ? 'Пропущено' : res.error,
        }).catch(() => {});
        await this.sendAdminMessage(`⏭ Чернетку ${draftId} пропущено.`);
      } else if (action === 'regen') {
        await this._api('answerCallbackQuery', {
          callback_query_id: cb.id,
          text: 'Перегенерую варіант...',
        }).catch(() => {});
        const res = await this.scheduler.regenerateDraft(draftId);
        if (res.ok) {
          await this.scheduler._sendApprovalCard(res.draft);
        } else {
          await this.sendAdminMessage(`⚠️ ${res.error}`);
        }
      }
    } catch (err) {
      await this.sendAdminMessage(`❌ Помилка обробки кнопки: ${err.message}`);
    }
    return { authorized: true, action, draftId };
  }

  async _handleMessage(msg) {
    const chatId = msg?.chat?.id;
    if (!this.isAuthorized(chatId)) {
      console.warn(
        `[security] Blocked unauthorized message from chat_id=${chatId} (@${msg?.from?.username || 'unknown'})`
      );
      return { authorized: false };
    }

    // Auto-connect Telegram channel when admin forwards a post from that channel
    const fwdChat =
      msg.forward_origin?.type === 'channel'
        ? msg.forward_origin.chat
        : msg.forward_from_chat?.type === 'channel'
          ? msg.forward_from_chat
          : null;
    if (fwdChat && fwdChat.id) {
      const target = fwdChat.username ? `@${fwdChat.username}` : String(fwdChat.id);
      const cleanId = target.replace(/[^a-zA-Z0-9_-]/g, '');
      const channelId = `telegram:${cleanId}`;

      // Persist to autoposter/.env
      const envPath = path.join(AUTOPOSTER_ROOT, '.env');
      if (fs.existsSync(envPath)) {
        let content = fs.readFileSync(envPath, 'utf8');
        const match = content.match(/^TELEGRAM_TARGET_CHANNELS=(.*)$/m);
        const existing = match
          ? match[1].split(',').map((s) => s.trim()).filter(Boolean)
          : [];
        if (!existing.includes(target)) existing.push(target);
        const nextLine = `TELEGRAM_TARGET_CHANNELS=${existing.join(',')}`;
        content = match
          ? content.replace(/^TELEGRAM_TARGET_CHANNELS=.*$/m, nextLine)
          : `${content}\n${nextLine}\n`;
        fs.writeFileSync(envPath, content, 'utf8');
      }

      // Activate adapter & channel live without restart
      if (this.scheduler?.adapters && !this.scheduler.adapters.has('telegram')) {
        this.scheduler.adapters.set(
          'telegram',
          new TelegramChannelAdapter(this.botToken, this.fetchImpl)
        );
      }
      this.store.state.channels[channelId] = {
        id: channelId,
        platform: 'telegram',
        label: `Telegram (${fwdChat.title || target})`,
        target,
        enabled: true,
        risky: false,
        cooldownHours: this.config.telegram.cooldownHours,
        lastPostedAt: null,
        lastPostId: null,
        consecutiveErrors: 0,
        pausedReason: null,
      };
      this.store.save();

      await this.sendAdminMessage(
        `✅ Telegram-канал підключено!\n• Назва: ${fwdChat.title || target}\n• Target: ${target}\n• ID: ${channelId}\n• Cooldown: ${this.config.telegram.cooldownHours}г\n\nПеревірити: /channels або /run_now`
      );
      return { authorized: true, command: 'auto_connect_channel', channelId };
    }

    const rawText = String(msg.text || '').trim();
    if (!rawText) return { authorized: true, handled: false };

    const [cmdToken, ...restParts] = rawText.split(/\s+/);
    const cmd = cmdToken.split('@')[0].toLowerCase();
    const argsText = rawText.slice(cmdToken.length).trim();

    if (cmd === '/start' || cmd === '/help') {
      await this.sendAdminMessage(this._formatHelp());
      return { authorized: true, command: cmd };
    }

    if (cmd === '/status') {
      const text = await this._formatStatus();
      await this.sendAdminMessage(text);
      return { authorized: true, command: cmd };
    }

    if (cmd === '/pause') {
      this.store.setEnabled(false);
      await this.sendAdminMessage('⏸ Автопостинг поставлено на паузу. Для відновлення: /resume');
      return { authorized: true, command: cmd };
    }

    if (cmd === '/resume') {
      this.store.setEnabled(true);
      await this.sendAdminMessage(
        `▶️ Автопостинг відновлено! Режим: ${this.store.state.dryRun ? 'DRY-RUN (тест)' : 'LIVE'}.`
      );
      return { authorized: true, command: cmd };
    }

    if (cmd === '/run_now') {
      const force = restParts[0]?.toLowerCase() === 'force';
      await this.sendAdminMessage(
        force
          ? '🚀 Запускаю примусовий цикл публікації (ігноруючи cooldown)...'
          : '🚀 Запускаю один цикл публікації зараз...'
      );
      await this.scheduler.runCycle({ trigger: 'manual', force });
      return { authorized: true, command: cmd };
    }

    if (cmd === '/queue') {
      await this.sendAdminMessage(this._formatQueue());
      return { authorized: true, command: cmd };
    }

    if (cmd === '/channels') {
      await this.sendAdminMessage(this._formatChannels());
      return { authorized: true, command: cmd };
    }

    if (cmd === '/toggle') {
      const channelId = restParts[0];
      if (!channelId) {
        await this.sendAdminMessage('Використання: /toggle <channel_id>\nСписок ID: /channels');
        return { authorized: true, command: cmd };
      }
      const ch = this.store.toggleChannel(channelId);
      if (!ch) {
        await this.sendAdminMessage(`❌ Канал "${channelId}" не знайдено. Дивись /channels`);
      } else {
        await this.sendAdminMessage(
          `${ch.enabled ? '✅ Увімкнено' : '⏸ Вимкнено'} канал: ${ch.label} (${ch.id})`
        );
      }
      return { authorized: true, command: cmd };
    }

    if (cmd === '/dryrun') {
      const mode = (restParts[0] || '').toLowerCase();
      if (mode === 'on' || mode === 'true') {
        this.store.setDryRun(true);
        await this.sendAdminMessage('🧪 DRY-RUN увімкнено (безпечний тестовий режим).');
      } else if (mode === 'off' || mode === 'false') {
        this.store.setDryRun(false);
        await this.sendAdminMessage('🟢 DRY-RUN вимкнено! Увімкнено бойовий режим LIVE.');
      } else {
        await this.sendAdminMessage(
          `Поточний режим: ${this.store.state.dryRun ? 'DRY-RUN (on)' : 'LIVE (off)'}\nЗмінити: /dryrun on або /dryrun off`
        );
      }
      return { authorized: true, command: cmd };
    }

    if (cmd === '/history') {
      await this.sendAdminMessage(this._formatHistory());
      return { authorized: true, command: cmd };
    }

    if (cmd === '/add_post') {
      if (!argsText) {
        await this.sendAdminMessage(
          'Надішли текст після команди:\n/add_post Ваш новий промо-текст або ідея для BurnNote'
        );
        return { authorized: true, command: cmd };
      }
      const post = this.store.addPost({ text: argsText });
      await this.sendAdminMessage(
        `✅ Додано в чергу (${post.id}):\n"${post.text.slice(0, 200)}"\nУсього постів у черзі: ${this.store.state.posts.length}`
      );
      return { authorized: true, command: cmd, postId: post.id };
    }

    // Any unknown slash command
    if (rawText.startsWith('/')) {
      await this.sendAdminMessage(`Невідома команда: ${cmd}\nНатисни /help для списку команд.`);
      return { authorized: true, command: 'unknown' };
    }

    // Plain text message from admin -> automatically add as new promo idea to queue
    const post = this.store.addPost({ text: rawText });
    await this.sendAdminMessage(
      `💡 Ідею додано в чергу постів (${post.id})!\n"${post.text.slice(0, 200)}"\nУсього в черзі: ${this.store.state.posts.length}. Запустити зараз: /run_now`
    );
    return { authorized: true, command: 'auto_add_post', postId: post.id };
  }

  _formatHelp() {
    return [
      '🔥 BurnNote Autoposter — Панель керування',
      '',
      'Команди:',
      '/status — стан, лічильники за 24г, наступний запуск, помилки',
      '/pause — поставити автопостинг на паузу',
      '/resume — відновити автопостинг',
      '/run_now — виконати 1 цикл публікації зараз (або /run_now force)',
      '/queue — переглянути чергу постів і майданчиків',
      '/channels — список підключених каналів та їх cooldown',
      '/toggle <channel_id> — увімкнути/вимкнути конкретний канал',
      '/add_post <текст> — додати новий промо-пост у чергу',
      '/history — останні 10 записів журналу публікацій',
      '/dryrun on|off — перемкнути тестовий (DRY-RUN) / бойовий (LIVE) режим',
      '',
      '💡 Також ти можеш просто надіслати будь-який текст у цей чат — бот автоматично додасть його як нову ідею в чергу.',
    ].join('\n');
  }

  async _formatStatus() {
    const s = this.store.state;
    const stats = this.store.getStats24h();
    const ollama = await checkOllamaHealth(this.config.ollama, this.fetchImpl);
    const channels = Object.values(s.channels);
    const activeCount = channels.filter((c) => c.enabled).length;
    const pendingCount = Object.keys(s.pendingApprovals || {}).length;

    const lines = [
      `📡 Стан BurnNote Autoposter`,
      `• Автопостинг: ${s.enabled ? '🟢 АКТИВНИЙ' : '⏸ НА ПАУЗІ'}`,
      `• Режим: ${s.dryRun ? '🧪 DRY-RUN (тест)' : '🚀 LIVE (бойовий)'}`,
      `• Підтвердження: ${s.approvalMode}`,
      `• Ollama LLM: ${
        ollama.ok
          ? `🟢 OK (${ollama.model}${ollama.hasModel ? '' : ' — модель не завантажена'})`
          : `⚪ вимкнено/недоступно (${ollama.reason})`
      }`,
      `• Наступний запуск: ${s.nextRunAt ? new Date(s.nextRunAt).toLocaleString('uk-UA') : 'не заплановано'}`,
      `• Активних каналів: ${activeCount} / ${channels.length}`,
      `• Постів у черзі: ${s.posts.length} | На підтвердженні: ${pendingCount}`,
      '',
      `📊 За останні 24 години:`,
      `• Опубліковано (LIVE): ${stats.sent}`,
      `• Тестових (DRY-RUN): ${stats.dry_run}`,
      `• Пропущено: ${stats.skipped}`,
      `• Помилок: ${stats.error}`,
    ];

    if (stats.recentErrors.length > 0) {
      lines.push('', '⚠️ Останні помилки:');
      for (const e of stats.recentErrors) {
        lines.push(`• [${e.channelId}] ${e.error}`);
      }
    }

    return lines.join('\n');
  }

  _formatQueue() {
    const posts = this.store.state.posts;
    const lines = [`🗂 Черга постів (${posts.length}):`];
    posts.slice(0, 8).forEach((p, idx) => {
      lines.push(
        `${idx + 1}. [${p.id}] (використано: ${p.usedCount || 0}) — ${p.title || p.text.slice(0, 70)}`
      );
    });
    if (posts.length > 8) {
      lines.push(`... і ще ${posts.length - 8} постів.`);
    }
    lines.push('', this._formatChannels());
    return lines.join('\n');
  }

  _formatChannels() {
    const channels = Object.values(this.store.state.channels);
    const nowMs = Date.now();
    const lines = [`📢 Майданчики (${channels.length}):`];
    for (const ch of channels) {
      const cd = isCooldownElapsed(ch, nowMs);
      const statusIcon = ch.enabled ? '🟢' : '⏸';
      const cdText = cd.ready ? 'готовий' : `чекати ${formatDuration(cd.remainingMs)}`;
      const riskTag = ch.risky ? ' [підтвердження]' : '';
      const pauseNote = ch.pausedReason ? ` — ${ch.pausedReason}` : '';
      lines.push(
        `${statusIcon} ${ch.label} (${ch.id}) | cooldown: ${ch.cooldownHours}г | ${cdText}${riskTag}${pauseNote}`
      );
    }
    return lines.join('\n');
  }

  _formatHistory() {
    const items = this.store.readHistory(10).reverse();
    if (items.length === 0) return '📜 Журнал публікацій поки порожній.';
    const lines = ['📜 Останні 10 записів журналу:'];
    for (const item of items) {
      const icon =
        item.status === 'sent'
          ? '✅'
          : item.status === 'dry_run'
            ? '🧪'
            : item.status === 'error'
              ? '❌'
              : '⏭';
      const time = new Date(item.timestamp).toLocaleTimeString('uk-UA');
      const detail = item.error ? `Помилка: ${item.error}` : item.externalUrl || item.postId;
      lines.push(`${icon} ${time} [${item.channelId}] ${item.status} — ${detail}`);
    }
    return lines.join('\n');
  }
}

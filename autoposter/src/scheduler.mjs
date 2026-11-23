import { adaptPostForPlatform } from './llm.mjs';
import { isRateLimitOrBanError } from './adapters/index.mjs';

export function isCooldownElapsed(channel, nowMs = Date.now()) {
  if (!channel.lastPostedAt) return { ready: true, remainingMs: 0 };
  const lastMs = Date.parse(channel.lastPostedAt);
  if (Number.isNaN(lastMs)) return { ready: true, remainingMs: 0 };
  const cooldownMs = (channel.cooldownHours || 1) * 60 * 60 * 1000;
  const elapsed = nowMs - lastMs;
  if (elapsed >= cooldownMs) return { ready: true, remainingMs: 0 };
  return { ready: false, remainingMs: cooldownMs - elapsed };
}

export function formatDuration(ms) {
  if (ms <= 0) return 'готово';
  const totalMin = Math.ceil(ms / 60_000);
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours > 0) return `${hours}г ${mins}хв`;
  return `${mins}хв`;
}

export class AutopostScheduler {
  constructor({ config, store, adapters, notifier, fetchImpl = fetch }) {
    this.config = config;
    this.store = store;
    this.adapters = adapters;
    this.notifier = notifier; // { sendAdminMessage(text, options?) }
    this.fetchImpl = fetchImpl;
    this._timer = null;
    this._runningCycle = false;
  }

  start() {
    this._scheduleNext();
  }

  stop() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
  }

  _computeNextDelayMs() {
    const baseMs = this.config.scheduler.intervalMinutes * 60_000;
    const jitterMax = this.config.scheduler.jitterMinutes * 60_000;
    if (jitterMax <= 0) return baseMs;
    const offset = Math.floor((Math.random() * 2 - 1) * jitterMax);
    return Math.max(60_000, baseMs + offset);
  }

  _scheduleNext() {
    this.stop();
    const delayMs = this._computeNextDelayMs();
    const nextRunIso = new Date(Date.now() + delayMs).toISOString();
    this.store.setNextRunAt(nextRunIso);

    this._timer = setTimeout(async () => {
      try {
        if (this.store.state.enabled) {
          await this.runCycle({ trigger: 'schedule' });
        }
      } catch (err) {
        console.error('[scheduler] Cycle error:', err);
      } finally {
        this._scheduleNext();
      }
    }, delayMs);

    if (typeof this._timer.unref === 'function') {
      this._timer.unref();
    }
  }

  _needsApproval(channel) {
    const mode = this.store.state.approvalMode || this.config.scheduler.approvalMode;
    if (mode === 'all') return true;
    if (mode === 'risky' && channel.risky) return true;
    return false;
  }

  /**
   * Runs one publication cycle across eligible channels.
   * @param {{ trigger?: 'schedule' | 'manual', force?: boolean }} options
   */
  async runCycle({ trigger = 'manual', force = false } = {}) {
    if (this._runningCycle) {
      return { skipped: true, reason: 'Cycle already in progress', results: [] };
    }
    this._runningCycle = true;
    const nowMs = Date.now();
    this.store.setLastCycleAt(new Date(nowMs).toISOString());

    const results = [];
    try {
      const channels = Object.values(this.store.state.channels);
      const activeChannels = channels.filter((c) => c.enabled && this.adapters.has(c.platform));

      if (activeChannels.length === 0) {
        const msg = 'Немає активних каналів для публікації.';
        if (trigger === 'manual') await this.notifier?.sendAdminMessage(`ℹ️ ${msg}`);
        return { skipped: true, reason: msg, results: [] };
      }

      for (const channel of activeChannels) {
        const cd = isCooldownElapsed(channel, nowMs);
        if (!force && !cd.ready) {
          results.push({
            channelId: channel.id,
            label: channel.label,
            status: 'skipped',
            reason: `cooldown (${formatDuration(cd.remainingMs)})`,
          });
          continue;
        }

        const post = this.store.pickNextPostForChannel(channel.id);
        if (!post) {
          results.push({
            channelId: channel.id,
            label: channel.label,
            status: 'skipped',
            reason: 'черга постів порожня',
          });
          continue;
        }

        const adapted = await adaptPostForPlatform(
          post,
          channel.platform,
          this.config.ollama,
          this.fetchImpl
        );

        // If approval is required, send interactive draft to admin instead of posting immediately
        if (this._needsApproval(channel) && !this.store.state.dryRun) {
          const draft = this.store.savePendingApproval({
            channelId: channel.id,
            platform: channel.platform,
            target: channel.target,
            label: channel.label,
            postId: post.id,
            title: adapted.title,
            text: adapted.text,
            adaptedBy: adapted.adaptedBy,
          });
          await this._sendApprovalCard(draft);
          results.push({
            channelId: channel.id,
            label: channel.label,
            status: 'pending_approval',
            draftId: draft.id,
          });
          continue;
        }

        const res = await this.publishToChannel({
          channel,
          postId: post.id,
          title: adapted.title,
          text: adapted.text,
          adaptedBy: adapted.adaptedBy,
        });
        results.push(res);
      }

      // Send summary report to Telegram if anything was published, errored, or manually triggered
      const meaningful = results.filter(
        (r) => r.status !== 'skipped' && r.status !== 'pending_approval'
      );
      if (meaningful.length > 0 || trigger === 'manual') {
        await this._sendCycleReport(results, trigger);
      }

      return { skipped: false, results };
    } finally {
      this._runningCycle = false;
    }
  }

  async publishToChannel({ channel, postId, title, text, adaptedBy }) {
    const isDryRun = this.store.state.dryRun || channel.platform === 'sandbox';
    const adapter = this.adapters.get(channel.platform);

    try {
      let pubResult;
      if (isDryRun) {
        const fakeId = `dry_${Date.now().toString(36)}`;
        pubResult = {
          ok: true,
          externalId: fakeId,
          externalUrl: `dry-run://${channel.platform}/${channel.target}/${fakeId}`,
          preview: text.slice(0, 140),
        };
      } else {
        pubResult = await adapter.publish({
          target: channel.target,
          title,
          text,
        });
      }

      const status = isDryRun ? 'dry_run' : 'sent';
      this.store.markPostPublished(channel.id, postId);
      this.store.appendHistory({
        channelId: channel.id,
        platform: channel.platform,
        target: channel.target,
        postId,
        status,
        adaptedBy,
        externalUrl: pubResult.externalUrl || null,
        error: null,
        preview: pubResult.preview || text.slice(0, 140),
      });

      return {
        channelId: channel.id,
        label: channel.label,
        postId,
        status,
        externalUrl: pubResult.externalUrl,
        adaptedBy,
        preview: text.slice(0, 120),
      };
    } catch (err) {
      const hardLimit = isRateLimitOrBanError(err);
      const { autoPaused } = this.store.recordChannelError(channel.id, err.message, hardLimit);
      this.store.appendHistory({
        channelId: channel.id,
        platform: channel.platform,
        target: channel.target,
        postId,
        status: 'error',
        adaptedBy,
        externalUrl: null,
        error: err.message,
        preview: text.slice(0, 140),
      });

      return {
        channelId: channel.id,
        label: channel.label,
        postId,
        status: 'error',
        error: err.message,
        autoPaused,
      };
    }
  }

  async approveDraft(draftId) {
    const draft = this.store.getPendingApproval(draftId);
    if (!draft) return { ok: false, error: 'Чернетку не знайдено або вже оброблено.' };
    const channel = this.store.state.channels[draft.channelId];
    if (!channel) return { ok: false, error: `Канал ${draft.channelId} не знайдено.` };

    this.store.removePendingApproval(draftId);
    const result = await this.publishToChannel({
      channel,
      postId: draft.postId,
      title: draft.title,
      text: draft.text,
      adaptedBy: draft.adaptedBy,
    });
    return { ok: result.status !== 'error', result };
  }

  skipDraft(draftId) {
    const draft = this.store.removePendingApproval(draftId);
    if (!draft) return { ok: false, error: 'Чернетку не знайдено.' };
    this.store.appendHistory({
      channelId: draft.channelId,
      platform: draft.platform,
      target: draft.target,
      postId: draft.postId,
      status: 'skipped',
      error: 'Skipped by admin',
      preview: draft.text.slice(0, 140),
    });
    return { ok: true, draft };
  }

  async regenerateDraft(draftId) {
    const draft = this.store.getPendingApproval(draftId);
    if (!draft) return { ok: false, error: 'Чернетку не знайдено.' };
    const post = this.store.state.posts.find((p) => p.id === draft.postId);
    if (!post) return { ok: false, error: 'Базовий пост не знайдено.' };

    const adapted = await adaptPostForPlatform(
      post,
      draft.platform,
      this.config.ollama,
      this.fetchImpl
    );
    draft.title = adapted.title;
    draft.text = adapted.text;
    draft.adaptedBy = adapted.adaptedBy;
    this.store.save();
    return { ok: true, draft };
  }

  async _sendApprovalCard(draft) {
    if (!this.notifier) return;
    const titleLine = draft.title ? `Заголовок: ${draft.title}\n\n` : '';
    const msg = [
      `📝 Чернетка на підтвердження`,
      `Майданчик: ${draft.label}`,
      `Адаптація: ${draft.adaptedBy}`,
      `---`,
      `${titleLine}${draft.text}`,
    ].join('\n');

    await this.notifier.sendAdminMessage(msg, {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ Опублікувати', callback_data: `approve:${draft.id}` },
            { text: '⏭ Пропустити', callback_data: `skip:${draft.id}` },
          ],
          [{ text: '🔄 Перегенерувати', callback_data: `regen:${draft.id}` }],
        ],
      },
    });
  }

  async _sendCycleReport(results, trigger) {
    if (!this.notifier) return;
    const modeTag = this.store.state.dryRun ? '[DRY-RUN]' : '[LIVE]';
    const header = `📊 Звіт циклу автопостингу ${modeTag} (${trigger === 'manual' ? 'ручний запуск' : 'за розкладом'})`;
    const lines = [header, ''];

    for (const r of results) {
      if (r.status === 'sent') {
        lines.push(`✅ ${r.label} — опубліковано (${r.postId})\n   ${r.externalUrl || ''}`);
      } else if (r.status === 'dry_run') {
        lines.push(`🧪 ${r.label} — тест (dry-run, ${r.postId})\n   "${r.preview}..."`);
      } else if (r.status === 'pending_approval') {
        lines.push(`⏳ ${r.label} — надіслано на підтвердження (${r.draftId})`);
      } else if (r.status === 'error') {
        const pauseNote = r.autoPaused ? ' [КАНАЛ АВТО-ПАУЗА!]' : '';
        lines.push(`❌ ${r.label} — помилка${pauseNote}: ${r.error}`);
      } else {
        lines.push(`⏭ ${r.label} — пропущено (${r.reason})`);
      }
    }

    await this.notifier.sendAdminMessage(lines.join('\n'));
  }
}

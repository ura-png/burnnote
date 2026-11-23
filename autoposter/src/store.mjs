import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function generateId(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(4).toString('hex')}`;
}

export function createDefaultPosts(siteUrl) {
  const now = new Date().toISOString();
  return [
    {
      id: 'post_seed_env',
      title: 'Stop pasting .env secrets into Slack or Telegram',
      text: `Still sending API keys, DB passwords, or .env snippets in chat history where they live forever? BurnNote encrypts your note in the browser with AES-256-GCM (the key stays in the URL #fragment, never sent to the server) and atomically destroys it after a single read.`,
      tags: ['cybersecurity', 'privacy', 'devtools', 'encryption'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_botshield',
      title: 'Why link previews break self-destructing notes (and how we fixed it)',
      text: `Most one-time secret links get accidentally burned by Telegram, Slack, or Discord link-preview crawlers before the recipient even clicks. BurnNote includes a Preview & Bot Shield plus client-side zero-knowledge AES-256-GCM encryption so only a real click unlocks and wipes the note.`,
      tags: ['infosec', 'webdev', 'privacy', 'nextjs'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_files',
      title: 'Share encrypted files up to 50MB that self-destruct after download',
      text: `Need to send a confidential PDF, SSH key, or backup archive without leaving copies on cloud drives? BurnNote encrypts files up to 50MB directly in your browser before upload and deletes them permanently after the recipient downloads them.`,
      tags: ['privacy', 'encryption', 'security', 'selfhosted'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_zeroknowledge',
      title: 'Zero-knowledge notes: even the server cannot read your secret',
      text: `With BurnNote, the 256-bit encryption key is generated locally in your browser via Web Crypto API and placed in the URL hash (#key=...). Browsers never transmit URL fragments to servers—so we literally cannot read your notes even if asked.`,
      tags: ['zeroknowledge', 'cryptography', 'privacy', 'opensource'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
    {
      id: 'post_seed_qr',
      title: 'Transfer sensitive credentials from desktop to phone securely',
      text: `Need to move a recovery phrase or temporary password from your laptop to a phone without emailing it to yourself? Create a one-time BurnNote, scan the generated QR code, read it once, and it vanishes from the database.`,
      tags: ['privacy', 'opsec', 'productivity', 'security'],
      url: siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    },
  ];
}

export class StateStore {
  constructor(dataDir, config) {
    this.dataDir = dataDir;
    this.config = config;
    this.statePath = path.join(dataDir, 'state.json');
    this.historyPath = path.join(dataDir, 'history.jsonl');
    fs.mkdirSync(this.dataDir, { recursive: true });
    this.state = this._loadState();
  }

  _loadState() {
    if (fs.existsSync(this.statePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
        return {
          enabled: Boolean(parsed.enabled),
          dryRun: parsed.dryRun !== undefined ? Boolean(parsed.dryRun) : this.config.scheduler.dryRun,
          approvalMode: parsed.approvalMode || this.config.scheduler.approvalMode,
          nextRunAt: parsed.nextRunAt || null,
          lastCycleAt: parsed.lastCycleAt || null,
          channels: parsed.channels && typeof parsed.channels === 'object' ? parsed.channels : {},
          posts: Array.isArray(parsed.posts) ? parsed.posts : createDefaultPosts(this.config.siteUrl),
          pendingApprovals:
            parsed.pendingApprovals && typeof parsed.pendingApprovals === 'object'
              ? parsed.pendingApprovals
              : {},
        };
      } catch {
        // Corrupted state file: back it up and start fresh
        const backup = `${this.statePath}.bak.${Date.now()}`;
        fs.copyFileSync(this.statePath, backup);
      }
    }

    const initial = {
      enabled: this.config.scheduler.autoStart,
      dryRun: this.config.scheduler.dryRun,
      approvalMode: this.config.scheduler.approvalMode,
      nextRunAt: null,
      lastCycleAt: null,
      channels: {},
      posts: createDefaultPosts(this.config.siteUrl),
      pendingApprovals: {},
    };
    this._saveState(initial);
    return initial;
  }

  _saveState(state = this.state) {
    const tmpPath = `${this.statePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.statePath);
  }

  save() {
    this._saveState(this.state);
  }

  /**
   * Synchronize channel definitions from active adapters while preserving
   * persisted cooldown timestamps, error counts, and manual enable/disable flags.
   */
  syncChannels(channelDefs) {
    const seen = new Set();
    for (const def of channelDefs) {
      seen.add(def.id);
      const existing = this.state.channels[def.id];
      if (!existing) {
        this.state.channels[def.id] = {
          id: def.id,
          platform: def.platform,
          label: def.label,
          target: def.target,
          enabled: def.enabled !== false,
          risky: Boolean(def.risky),
          cooldownHours: def.cooldownHours,
          lastPostedAt: null,
          lastPostId: null,
          consecutiveErrors: 0,
          pausedReason: null,
        };
      } else {
        existing.platform = def.platform;
        existing.label = def.label;
        existing.target = def.target;
        existing.risky = Boolean(def.risky);
        existing.cooldownHours = def.cooldownHours;
      }
    }
    // Mark channels no longer in env config as unconfigured (disabled)
    for (const [id, ch] of Object.entries(this.state.channels)) {
      if (!seen.has(id)) {
        ch.enabled = false;
        ch.pausedReason = ch.pausedReason || 'Removed from .env configuration';
      }
    }
    this.save();
  }

  setEnabled(enabled) {
    this.state.enabled = Boolean(enabled);
    this.save();
  }

  setDryRun(dryRun) {
    this.state.dryRun = Boolean(dryRun);
    this.save();
  }

  setNextRunAt(isoString) {
    this.state.nextRunAt = isoString;
    this.save();
  }

  setLastCycleAt(isoString) {
    this.state.lastCycleAt = isoString;
    this.save();
  }

  toggleChannel(channelId, enabled = null) {
    const ch = this.state.channels[channelId];
    if (!ch) return null;
    ch.enabled = enabled === null ? !ch.enabled : Boolean(enabled);
    if (ch.enabled) {
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
    }
    this.save();
    return ch;
  }

  addPost({ text, title = null, tags = [], url = null }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      throw new Error('Post text cannot be empty');
    }
    const post = {
      id: generateId('post'),
      title: title ? String(title).trim() : cleanText.slice(0, 80),
      text: cleanText,
      tags: Array.isArray(tags) && tags.length > 0 ? tags : ['privacy', 'security', 'burnnote'],
      url: url || this.config.siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.state.posts.unshift(post);
    this.save();
    return post;
  }

  /**
   * Picks the next post for a given channel:
   * - Never repeats the channel's immediately previous post (if >1 post exists)
   * - Prefers least-used / oldest-used posts for natural rotation
   */
  pickNextPostForChannel(channelId) {
    const posts = this.state.posts;
    if (!posts.length) return null;
    const ch = this.state.channels[channelId];
    const lastPostId = ch?.lastPostId || null;

    let candidates = posts.filter((p) => p.id !== lastPostId);
    if (candidates.length === 0) candidates = posts;

    const sorted = [...candidates].sort((a, b) => {
      if ((a.usedCount || 0) !== (b.usedCount || 0)) {
        return (a.usedCount || 0) - (b.usedCount || 0);
      }
      const aTime = a.lastUsedAt ? Date.parse(a.lastUsedAt) : 0;
      const bTime = b.lastUsedAt ? Date.parse(b.lastUsedAt) : 0;
      return aTime - bTime;
    });

    return sorted[0];
  }

  markPostPublished(channelId, postId, nowIso = new Date().toISOString()) {
    const ch = this.state.channels[channelId];
    if (ch) {
      ch.lastPostedAt = nowIso;
      ch.lastPostId = postId;
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
    }
    const post = this.state.posts.find((p) => p.id === postId);
    if (post) {
      post.usedCount = (post.usedCount || 0) + 1;
      post.lastUsedAt = nowIso;
    }
    this.save();
  }

  recordChannelError(channelId, errorMessage, isHardBanOrRateLimit = false) {
    const ch = this.state.channels[channelId];
    if (!ch) return { autoPaused: false, channel: null };
    ch.consecutiveErrors = (ch.consecutiveErrors || 0) + 1;
    let autoPaused = false;
    if (
      isHardBanOrRateLimit ||
      ch.consecutiveErrors >= this.config.scheduler.maxConsecutiveErrors
    ) {
      ch.enabled = false;
      ch.pausedReason = `Auto-paused after error: ${errorMessage}`;
      autoPaused = true;
    }
    this.save();
    return { autoPaused, channel: ch };
  }

  savePendingApproval(draft) {
    const id = draft.id || generateId('draft');
    const record = {
      ...draft,
      id,
      createdAt: new Date().toISOString(),
    };
    this.state.pendingApprovals[id] = record;
    this.save();
    return record;
  }

  getPendingApproval(draftId) {
    return this.state.pendingApprovals[draftId] || null;
  }

  removePendingApproval(draftId) {
    const existing = this.state.pendingApprovals[draftId] || null;
    delete this.state.pendingApprovals[draftId];
    this.save();
    return existing;
  }

  appendHistory(entry) {
    const record = {
      timestamp: new Date().toISOString(),
      ...entry,
    };
    fs.appendFileSync(this.historyPath, `${JSON.stringify(record)}\n`, 'utf8');
    return record;
  }

  readHistory(limit = 50) {
    if (!fs.existsSync(this.historyPath)) return [];
    const lines = fs
      .readFileSync(this.historyPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean);
    const slice = limit > 0 ? lines.slice(-limit) : lines;
    const parsed = [];
    for (const line of slice) {
      try {
        parsed.push(JSON.parse(line));
      } catch {
        // skip malformed line
      }
    }
    return parsed;
  }

  getStats24h(nowMs = Date.now()) {
    const cutoff = nowMs - 24 * 60 * 60 * 1000;
    const all = this.readHistory(1000);
    const stats = { sent: 0, dry_run: 0, error: 0, skipped: 0, recentErrors: [] };
    for (const item of all) {
      const ts = Date.parse(item.timestamp || 0);
      if (Number.isNaN(ts) || ts < cutoff) continue;
      if (item.status === 'sent') stats.sent += 1;
      else if (item.status === 'dry_run') stats.dry_run += 1;
      else if (item.status === 'error') {
        stats.error += 1;
        stats.recentErrors.push(item);
      } else if (item.status === 'skipped') stats.skipped += 1;
    }
    stats.recentErrors = stats.recentErrors.slice(-3);
    return stats;
  }
}

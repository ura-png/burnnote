/**
 * Platform-aware content adaptation via local Ollama (e.g. gemma2:9b / gemma4:26b)
 * with clean deterministic fallback if Ollama is disabled or unreachable.
 */

const PLATFORM_RULES = {
  x: {
    maxLength: 270,
    style:
      'Write a crisp, natural developer/privacy tweet (max 230 chars before URL). Avoid hype/spam words, include at most 2 relevant hashtags, and include the URL once.',
  },
  bluesky: {
    maxLength: 295,
    style:
      'Write a concise, genuine Bluesky post for a privacy-conscious tech audience (max 250 chars before URL). Natural tone, no aggressive marketing, include the URL.',
  },
  mastodon: {
    maxLength: 480,
    style:
      'Write a thoughtful Mastodon post for infosec/open-source/privacy users (max 420 chars before URL). Include 2-3 relevant hashtags and the URL.',
  },
  telegram: {
    maxLength: 1200,
    style:
      'Write a clean, well-structured Telegram channel post in Ukrainian or English (match the input idea language). Use a clear hook, 2-3 short bullet points of real value, and the URL at the bottom.',
  },
  reddit: {
    maxLength: 2500,
    style:
      'Write a helpful, non-promotional Reddit post tailored for technical/privacy subreddits. Return JSON with keys "title" (max 140 chars, informative, not clickbait) and "body" (practical explanation of the problem and how BurnNote solves it, with the URL naturally included).',
  },
  discord: {
    maxLength: 1000,
    style:
      'Write a concise, friendly Discord community update explaining the practical security/privacy benefit and including the URL.',
  },
  sandbox: {
    maxLength: 500,
    style: 'Write a concise preview post with the URL.',
  },
};

export function deterministicFormat(post, platform) {
  const url = post.url || '';
  const tags = (post.tags || [])
    .slice(0, platform === 'x' ? 2 : 3)
    .map((t) => `#${String(t).replace(/^#/, '')}`)
    .join(' ');

  if (platform === 'reddit') {
    return {
      title: (post.title || post.text.slice(0, 100)).slice(0, 140),
      text: `${post.text}\n\nLink: ${url}`.trim(),
      adaptedBy: 'fallback',
    };
  }

  if (platform === 'x' || platform === 'bluesky') {
    const limit = platform === 'x' ? 275 : 295;
    const suffix = `\n\n${url}${tags ? ` ${tags}` : ''}`;
    const maxBody = Math.max(60, limit - suffix.length);
    let body = post.text.trim();
    if (body.length > maxBody) {
      body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    }
    return {
      title: post.title || null,
      text: `${body}${suffix}`.trim(),
      adaptedBy: 'fallback',
    };
  }

  if (platform === 'mastodon') {
    const suffix = `\n\n${url}${tags ? `\n${tags}` : ''}`;
    const maxBody = Math.max(80, 480 - suffix.length);
    let body = post.text.trim();
    if (body.length > maxBody) {
      body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    }
    return {
      title: post.title || null,
      text: `${body}${suffix}`.trim(),
      adaptedBy: 'fallback',
    };
  }

  // Telegram, Discord, Sandbox
  const header = post.title ? `🔥 ${post.title}\n\n` : '';
  const footer = url ? `\n\n🔗 ${url}` : '';
  return {
    title: post.title || null,
    text: `${header}${post.text.trim()}${footer}`.trim(),
    adaptedBy: 'fallback',
  };
}

export async function checkOllamaHealth(ollamaConfig, fetchImpl = fetch) {
  if (!ollamaConfig?.enabled) {
    return { ok: false, reason: 'disabled' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetchImpl(`${ollamaConfig.url}/api/tags`, {
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name);
    const hasModel = models.some(
      (m) => m === ollamaConfig.model || m.startsWith(`${ollamaConfig.model}:`)
    );
    return { ok: true, model: ollamaConfig.model, hasModel, models };
  } catch (err) {
    return { ok: false, reason: err.message };
  } finally {
    clearTimeout(timer);
  }
}

export async function adaptPostForPlatform(post, platform, ollamaConfig, fetchImpl = fetch) {
  const fallback = deterministicFormat(post, platform);
  if (!ollamaConfig?.enabled || platform === 'sandbox') {
    return fallback;
  }

  const rule = PLATFORM_RULES[platform] || PLATFORM_RULES.telegram;
  const prompt = [
    'You are a careful technical copywriter for BurnNote (zero-knowledge self-destructing encrypted notes & files up to 50MB).',
    `Platform: ${platform}`,
    `Instructions: ${rule.style}`,
    'Do NOT invent fake metrics or fake claims. Output ONLY the final post text (or strict JSON for Reddit). No preamble, no quotes around the whole message.',
    '',
    `Base title: ${post.title || ''}`,
    `Base idea: ${post.text}`,
    `URL to include: ${post.url || ''}`,
    `Suggested tags: ${(post.tags || []).join(', ')}`,
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ollamaConfig.timeoutMs || 45000);

  try {
    const res = await fetchImpl(`${ollamaConfig.url}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaConfig.model,
        prompt,
        stream: false,
        options: { temperature: 0.7 },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      return fallback;
    }

    const data = await res.json();
    let raw = String(data.response || '').trim();
    if (!raw) return fallback;

    if (platform === 'reddit') {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.title && parsed.body) {
            return {
              title: String(parsed.title).trim().slice(0, 140),
              text: String(parsed.body).trim().slice(0, rule.maxLength),
              adaptedBy: `ollama:${ollamaConfig.model}`,
            };
          }
        } catch {
          // fall through to fallback
        }
      }
      return fallback;
    }

    // Ensure URL is present and length respects platform limit
    if (post.url && !raw.includes(post.url)) {
      raw = `${raw}\n\n${post.url}`;
    }
    if (raw.length > rule.maxLength) {
      raw = `${raw.slice(0, rule.maxLength - 1).trimEnd()}…`;
    }

    return {
      title: post.title || null,
      text: raw,
      adaptedBy: `ollama:${ollamaConfig.model}`,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

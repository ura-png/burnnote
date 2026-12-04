import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { checkDistributedRateLimit } from '@/lib/rate-limit-server';
import { isSupabaseConfigured, supabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

const BOT_UA_REGEX =
  /\b(bot|crawler|spider|slurp|curl|wget|python|httpclient|headless|lighthouse|pingdom|uptimerobot|vercel|github|telegrambot|slackbot|discordbot|twitterbot|facebookexternalhit|whatsapp)\b/i;

function sanitizeSource(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, '')
    .slice(0, 40);
  return s || '';
}

function inferSourceFromHost(host: string): string {
  const h = host.toLowerCase();
  if (!h) return 'direct';
  if (h.includes('bsky.app') || h.includes('bluesky')) return 'bluesky';
  if (h.includes('mastodon') || h.includes('fosstodon') || h.includes('infosec.exchange')) return 'mastodon';
  if (h.includes('dev.to')) return 'devto';
  if (h.includes('telegra.ph')) return 'telegraph';
  if (h.includes('t.me') || h.includes('telegram')) return 'telegram';
  if (h.includes('primal.net') || h.includes('snort.social') || h.includes('njump') || h.includes('damus')) return 'nostr';
  if (h.includes('t.co') || h.includes('x.com') || h.includes('twitter.com')) return 'x';
  if (h.includes('google.')) return 'google';
  if (h.includes('bing.com') || h.includes('duckduckgo.com')) return 'search';
  if (h.includes('github.com')) return 'github';
  if (h.includes('reddit.com')) return 'reddit';
  if (h.includes('linkedin.com') || h.includes('lnkd.in')) return 'linkedin';
  if (h.includes('threads.net')) return 'threads';
  if (h.includes('ycombinator.com')) return 'hackernews';
  if (h.includes('producthunt.com')) return 'producthunt';
  if (h.includes('alternativeto.net')) return 'alternativeto';
  if (h.includes('tiktok.com')) return 'tiktok';
  if (h.includes('youtube.com') || h.includes('youtu.be')) return 'youtube';
  if (h.includes('instagram.com')) return 'instagram';
  if (h.includes('dou.ua')) return 'dou';
  if (h.includes('indiehackers.com')) return 'indiehackers';
  return h.slice(0, 40);
}

function sanitizePath(raw: unknown): string {
  const p = String(raw || '/').trim().split('?')[0].split('#')[0];
  // Never store secret note IDs or admin paths (Zero-Knowledge guarantee)
  if (p.startsWith('/n/')) return '/n/[note]';
  if (p.startsWith('/security')) return '/security';
  const cleaned = p.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 64);
  return cleaned.startsWith('/') ? cleaned : '/';
}

export async function POST(req: NextRequest) {
  const noStore = { 'Cache-Control': 'no-store' };
  const ua = req.headers.get('user-agent') || '';
  if (!ua || BOT_UA_REGEX.test(ua)) {
    return NextResponse.json({ ok: true, ignored: true }, { status: 200, headers: noStore });
  }

  const clientIp = extractClientIpFromHeaders(req.headers);
  const allowed = await checkDistributedRateLimit('analytics:visit', clientIp, 30, 60);
  if (!allowed) {
    return NextResponse.json({ ok: true, throttled: true }, { status: 200, headers: noStore });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true }, { status: 200, headers: noStore });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      path?: string;
      utm_source?: string;
      referrer?: string;
    };

    const safePath = sanitizePath(body.path);
    const currentHost = (req.headers.get('host') || '').split(':')[0].toLowerCase();
    let refHost = '';
    if (body.referrer) {
      try {
        const u = new URL(body.referrer);
        const refHostname = u.hostname.toLowerCase();
        const isSameSite =
          (currentHost && (refHostname === currentHost || refHostname.endsWith(`.${currentHost}`))) ||
          u.host.includes('burnnote-vault.vercel.app') ||
          u.host.includes('localhost');
        if (u.host && !isSameSite) {
          refHost = u.host.toLowerCase().slice(0, 80);
        }
      } catch {}
    }

    const utmSource = sanitizeSource(body.utm_source);
    const source = utmSource || inferSourceFromHost(refHost);

    // Daily rotating salted hash (impossible to reverse into IP, zero PII)
    const dayBucket = new Date().toISOString().slice(0, 10);
    const salt = process.env.CRON_SECRET || 'burnnote-visit-salt';
    const visitorHash = crypto
      .createHash('sha256')
      .update(`${dayBucket}:${salt}:${clientIp}:${ua.slice(0, 80)}`)
      .digest('hex')
      .slice(0, 20);

    await supabaseAdmin.from('autoposter_history').insert({
      timestamp: new Date().toISOString(),
      channel_id: source,
      platform: 'site',
      target: safePath,
      post_id: visitorHash,
      status: 'visit',
      external_url: null,
      error: null,
      preview: refHost || null,
    });

    return NextResponse.json({ ok: true }, { status: 200, headers: noStore });
  } catch {
    return NextResponse.json({ ok: true }, { status: 200, headers: noStore });
  }
}

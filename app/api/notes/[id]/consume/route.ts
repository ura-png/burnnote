import { NextRequest, NextResponse } from 'next/server';
import { consumeNoteAction } from '@/app/actions';
import { consumeNoteSchema, hasForbiddenPrototypeKeys } from '@/lib/validations';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

const MAX_CONSUME_BODY_BYTES = 4096;
const LINK_PREVIEW_BOT_UA_REGEX =
  /\b(TelegramBot|WhatsApp|Discordbot|Slackbot|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|SkypeUriPreview|Proofpoint|Mimecast|Google-InspectionTool|bingpreview)\b/i;

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const baseHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
  };

  try {
    // 0A. Block messenger link-previewers & email security crawlers from ever burning a secret
    const ua = req.headers.get('user-agent') || '';
    if (LINK_PREVIEW_BOT_UA_REGEX.test(ua)) {
      return NextResponse.json(
        { success: false, error: 'Automated link-preview crawlers are blocked from reading secrets (403).' },
        { status: 403, headers: baseHeaders }
      );
    }

    // 0B. Check IP Blocklist FIRST before reading request body
    const clientIp = extractClientIpFromHeaders(req.headers);
    if (await isIpBlockedDistributed(clientIp)) {
      return NextResponse.json(
        { success: false, locked: true, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).' },
        { status: 403, headers: baseHeaders }
      );
    }

    const contentLength = Number(req.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_CONSUME_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Payload too large.' },
        { status: 413, headers: baseHeaders }
      );
    }

    const noteId = params?.id;
    let passwordHashAttempt: string | undefined = undefined;
    let consumeTicket: string | undefined = undefined;

    try {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_CONSUME_BODY_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Payload too large.' },
          { status: 413, headers: baseHeaders }
        );
      }
      if (rawText.trim()) {
        const contentType = req.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          return NextResponse.json(
            { success: false, error: 'Content-Type must be application/json.' },
            { status: 415, headers: baseHeaders }
          );
        }
        let body: any;
        try {
          body = JSON.parse(rawText);
        } catch {
          return NextResponse.json(
            { success: false, error: 'Invalid JSON body.' },
            { status: 400, headers: baseHeaders }
          );
        }
        if (hasForbiddenPrototypeKeys(body)) {
          await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
          return NextResponse.json(
            { success: false, error: 'Forbidden JSON structure (Prototype Pollution Shield).' },
            { status: 400, headers: baseHeaders }
          );
        }
        passwordHashAttempt = body?.passwordHashAttempt ?? body?.passwordHash;
        consumeTicket = typeof body?.consumeTicket === 'string' ? body.consumeTicket : undefined;
      }
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid request body.' },
        { status: 400, headers: baseHeaders }
      );
    }

    // 1. Zod Validation (rate-limit malformed probe floods)
    const validation = consumeNoteSchema.safeParse({ noteId, passwordHashAttempt, consumeTicket });
    if (!validation.success) {
      const fuzzAllowed = await checkDistributedRateLimit('invalid:consume', clientIp, 20, 60);
      if (!fuzzAllowed) {
        await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
        return NextResponse.json(
          { success: false, locked: true, error: 'Забагато невалідних запитів (429).' },
          { status: 429, headers: { ...baseHeaders, 'Retry-After': '60' } }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: 'Невалідні параметри запиту (Validation Error)',
          issues: validation.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        },
        { status: 400, headers: baseHeaders }
      );
    }

    // 2. Consume Note with Distributed Anti-Bruteforce Defense & Shield Gate Ticket
    const result = await consumeNoteAction(noteId, passwordHashAttempt, consumeTicket);

    if (!result.success) {
      const status = result.locked ? 429 : result.passwordFailed ? 401 : 404;
      const headers = result.locked ? { ...baseHeaders, 'Retry-After': '900' } : baseHeaders;
      return NextResponse.json(result, { status, headers });
    }

    return NextResponse.json(result, { status: 200, headers: baseHeaders });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Внутрішня помилка виконання операції.' },
      { status: 500, headers: baseHeaders }
    );
  }
}

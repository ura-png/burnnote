import { NextRequest, NextResponse } from 'next/server';
import { createBurnNoteAction } from '@/app/actions';
import { createNoteSchema, hasForbiddenPrototypeKeys } from '@/lib/validations';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  recordThreatStrikeDistributed,
} from '@/lib/rate-limit-server';

const MAX_CREATE_BODY_BYTES = 1_750_000; // 1.75 MB hard HTTP body cap (matches Enterprise 1.6 MB ciphertext + JSON)

export async function POST(req: NextRequest) {
  const baseHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    Pragma: 'no-cache',
    Expires: '0',
  };

  // 0. Check IP Blocklist FIRST before reading up to 3 MB into memory
  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, blocked: true, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403 Blocked).' },
      { status: 403, headers: baseHeaders }
    );
  }

  // Enforce JSON Content-Type
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415, headers: baseHeaders }
    );
  }

  // Enforce hard Content-Length pre-check before reading body into memory
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (!Number.isFinite(parsedLength) || parsedLength > MAX_CREATE_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Розмір запиту перевищує максимально допустимий ліміт (413 Payload Too Large).' },
        { status: 413, headers: baseHeaders }
      );
    }
  }

  try {
    let rawText: string;
    try {
      rawText = await req.text();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid request body' },
        { status: 400, headers: baseHeaders }
      );
    }

    if (Buffer.byteLength(rawText, 'utf8') > MAX_CREATE_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Розмір запиту перевищує максимально допустимий ліміт (413 Payload Too Large).' },
        { status: 413, headers: baseHeaders }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON body' },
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

    // 1. Strict Zod Validation (rate-limit repeated malformed/tampered parameter fuzzing so bots get auto-banned)
    const validation = createNoteSchema.safeParse(body);
    if (!validation.success) {
      const fuzzAllowed = await checkDistributedRateLimit('invalid:create', clientIp, 20, 60);
      if (!fuzzAllowed) {
        await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
        return NextResponse.json(
          { success: false, rateLimited: true, error: 'Забагато невалідних запитів (429).' },
          { status: 429, headers: { ...baseHeaders, 'Retry-After': '60' } }
        );
      }
      return NextResponse.json(
        {
          success: false,
          error: 'Помилка валідації вхідних даних (Validation Error)',
          issues: validation.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        },
        { status: 400, headers: baseHeaders }
      );
    }

    // 2. Delegate to validated Server Action logic (extracts IP directly from trusted request headers)
    const result = await createBurnNoteAction(validation.data);

    if (!result.success) {
      const status = (result as any).rateLimited
        ? 429
        : (result as any).blocked || (result as any).termsRequired
        ? 403
        : 400;
      const headers = (result as any).rateLimited
        ? { ...baseHeaders, 'Retry-After': '60' }
        : baseHeaders;
      return NextResponse.json(result, { status, headers });
    }

    return NextResponse.json(result, { status: 201, headers: baseHeaders });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Внутрішня помилка обробки запиту.' },
      { status: 500, headers: baseHeaders }
    );
  }
}

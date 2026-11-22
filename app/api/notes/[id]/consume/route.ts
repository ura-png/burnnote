import { NextRequest, NextResponse } from 'next/server';
import { consumeNoteAction } from '@/app/actions';
import { consumeNoteSchema } from '@/lib/validations';

const MAX_CONSUME_BODY_BYTES = 4096;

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
    const contentLength = Number(req.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_CONSUME_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: 'Payload too large.' },
        { status: 413, headers: baseHeaders }
      );
    }

    const noteId = params?.id;
    let passwordHashAttempt: string | undefined = undefined;

    try {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_CONSUME_BODY_BYTES) {
        return NextResponse.json(
          { success: false, error: 'Payload too large.' },
          { status: 413, headers: baseHeaders }
        );
      }
      if (rawText.trim()) {
        const body = JSON.parse(rawText);
        passwordHashAttempt = body?.passwordHashAttempt || body?.passwordHash;
      }
    } catch {}

    // 1. Zod Validation
    const validation = consumeNoteSchema.safeParse({ noteId, passwordHashAttempt });
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Невалідні параметри запиту (Validation Error)',
          issues: validation.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        },
        { status: 400, headers: baseHeaders }
      );
    }

    // 2. Consume Note with Distributed Anti-Bruteforce Defense
    const result = await consumeNoteAction(noteId, passwordHashAttempt);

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

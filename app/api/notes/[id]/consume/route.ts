import { NextRequest, NextResponse } from 'next/server';
import { consumeNoteAction } from '@/app/actions';
import { consumeNoteSchema } from '@/lib/validations';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const noteId = params?.id;
    let passwordHashAttempt: string | undefined = undefined;

    try {
      const body = await req.json();
      passwordHashAttempt = body.passwordHashAttempt || body.passwordHash;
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
        { status: 400 }
      );
    }

    // 2. Consume Note with Anti-Bruteforce Defense
    const clientIp = 
      req.headers.get('cf-connecting-ip')?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    const result = await consumeNoteAction(noteId, passwordHashAttempt, clientIp);

    const baseHeaders: Record<string, string> = {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    };

    if (!result.success) {
      const status = result.locked ? 429 : result.passwordFailed ? 401 : 404;
      const headers = result.locked ? { ...baseHeaders, 'Retry-After': '900' } : baseHeaders;
      return NextResponse.json(result, { status, headers });
    }

    return NextResponse.json(result, { status: 200, headers: baseHeaders });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: 'Помилка виконання операції: ' + (err.message || 'Unknown error') },
      { status: 500 }
    );
  }
}

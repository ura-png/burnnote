import { NextRequest, NextResponse } from 'next/server';
import { createBurnNoteAction } from '@/app/actions';
import { createNoteSchema } from '@/lib/validations';

export async function POST(req: NextRequest) {
  // Enforce JSON Content-Type
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415 }
    );
  }

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON body' },
        { status: 400 }
      );
    }

    // 1. Zod Validation
    const validation = createNoteSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Помилка валідації вхідних даних (Validation Error)',
          issues: validation.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        },
        { status: 400 }
      );
    }

    // 2. Client IP extraction with trusted headers
    const clientIp = 
      req.headers.get('cf-connecting-ip')?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      '127.0.0.1';

    // 3. Delegate to validated Server Action logic
    const result = await createBurnNoteAction({
      ...validation.data,
      clientIp,
    });

    const baseHeaders: Record<string, string> = {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    };

    if (!result.success) {
      const status = (result as any).rateLimited
        ? 429
        : (result as any).blocked || (result as any).termsRequired
        ? 403
        : 400;
      const headers = (result as any).rateLimited
        ? { ...baseHeaders, 'Retry-After': '60', 'X-RateLimit-Limit': '15' }
        : baseHeaders;
      return NextResponse.json(result, { status, headers });
    }

    return NextResponse.json(result, { status: 201, headers: baseHeaders });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: 'Помилка обробки запиту: ' + (err.message || 'Unknown error') },
      { status: 500 }
    );
  }
}

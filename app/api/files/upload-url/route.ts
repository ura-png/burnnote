import { NextRequest, NextResponse } from 'next/server';
import { createSignedFileUploadUrlAction } from '@/app/actions';

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const clientIp =
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1';

  const result = await createSignedFileUploadUrlAction({
    fileSizeBytes: Number(body?.fileSizeBytes),
    clientIp,
  });

  const headers: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  if (!result.success) {
    if (result.rateLimited) {
      headers['Retry-After'] = '60';
    }
    return NextResponse.json(result, { status: result.status || 400, headers });
  }

  return NextResponse.json(result, { status: 200, headers });
}

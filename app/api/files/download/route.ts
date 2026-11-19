import { NextRequest, NextResponse } from 'next/server';
import { getSignedFileDownloadUrlAction } from '@/app/actions';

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

  const token = typeof body?.token === 'string' ? body.token : '';
  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Missing file download token.' },
      { status: 400 }
    );
  }

  const clientIp =
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1';

  const result = await getSignedFileDownloadUrlAction(token, clientIp);

  const headers: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  if (!result.success) {
    return NextResponse.json(result, { status: result.status || 400, headers });
  }

  return NextResponse.json(result, { status: 200, headers });
}

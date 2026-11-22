import { NextRequest, NextResponse } from 'next/server';
import { burnStorageFileAction } from '@/app/actions';

const MAX_BODY_BYTES = 4096;

/**
 * POST /api/files/burn
 * Immediately removes a burned note's encrypted blob from private bucket `burnnote-files`.
 * Accepts both `application/json` (fetch) and `text/plain` (navigator.sendBeacon on tab close).
 */
export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413, headers });
  }

  let token = '';
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413, headers });
    }
    const parsed = JSON.parse(rawText);
    token = typeof parsed?.token === 'string' ? parsed.token : '';
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400, headers });
  }

  if (!token || token.length > 512) {
    return NextResponse.json({ success: false, error: 'Missing burn token' }, { status: 400, headers });
  }

  const result = await burnStorageFileAction(token);
  return NextResponse.json(result, {
    status: result.success ? 200 : 401,
    headers,
  });
}

import { NextRequest, NextResponse } from 'next/server';
import { burnStorageFileAction } from '@/app/actions';

/**
 * POST /api/files/burn
 * Immediately removes a burned note's encrypted blob from private bucket `burnnote-files`.
 * Accepts both `application/json` (fetch) and `text/plain` (navigator.sendBeacon on tab close).
 */
export async function POST(req: NextRequest) {
  let token = '';
  try {
    const rawText = await req.text();
    const parsed = JSON.parse(rawText);
    token = typeof parsed?.token === 'string' ? parsed.token : '';
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
  }

  if (!token) {
    return NextResponse.json({ success: false, error: 'Missing burn token' }, { status: 400 });
  }

  const result = await burnStorageFileAction(token);
  return NextResponse.json(result, {
    status: result.success ? 200 : 401,
    headers: { 'Cache-Control': 'no-store' },
  });
}

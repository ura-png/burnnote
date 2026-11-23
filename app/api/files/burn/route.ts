import { NextRequest, NextResponse } from 'next/server';
import { burnStorageFileAction } from '@/app/actions';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed } from '@/lib/rate-limit-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';

const MAX_BODY_BYTES = 4096;

/**
 * POST /api/files/burn
 * Immediately removes a burned note's encrypted blob from private bucket `burnnote-files`.
 * Accepts both `application/json` (fetch) and `text/plain` (navigator.sendBeacon on tab close).
 */
export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };

  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers }
    );
  }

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
    if (hasForbiddenPrototypeKeys(parsed)) {
      await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
      return NextResponse.json({ success: false, error: 'Forbidden payload' }, { status: 400, headers });
    }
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

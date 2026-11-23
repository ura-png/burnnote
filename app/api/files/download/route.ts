import { NextRequest, NextResponse } from 'next/server';
import { getSignedFileDownloadUrlAction } from '@/app/actions';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed } from '@/lib/rate-limit-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';

const MAX_BODY_BYTES = 4096;

export async function POST(req: NextRequest) {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    Pragma: 'no-cache',
  };

  const clientIp = extractClientIpFromHeaders(req.headers);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers }
    );
  }

  const contentType = req.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415, headers }
    );
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413, headers });
  }

  let body: any;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json({ success: false, error: 'Payload too large' }, { status: 413, headers });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400, headers });
  }

  if (hasForbiddenPrototypeKeys(body)) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json({ success: false, error: 'Forbidden JSON structure' }, { status: 400, headers });
  }

  const token = typeof body?.token === 'string' ? body.token : '';
  if (!token || token.length > 512) {
    return NextResponse.json(
      { success: false, error: 'Missing or invalid file download token.' },
      { status: 400, headers }
    );
  }

  const result = await getSignedFileDownloadUrlAction(token);

  if (!result.success) {
    return NextResponse.json(result, { status: result.status || 400, headers });
  }

  return NextResponse.json(result, { status: 200, headers });
}

import { NextRequest, NextResponse } from 'next/server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import {
  checkDistributedRateLimit,
  isIpBlockedDistributed,
  shouldLogSecurityEvent,
} from '@/lib/rate-limit-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_CSP_REPORT_BYTES = 4096;

function sanitizeReportField(value: unknown, maxLen: number = 140): string {
  if (typeof value !== 'string') return '';
  // Strip query strings / URL fragments so sensitive paths or tokens never enter security_logs
  return value
    .split('#')[0]
    .split('?')[0]
    .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Active Content-Security-Policy (CSP) Violation Telemetry Endpoint
 * Receives browser-generated CSP reports (`application/csp-report` or `application/json`)
 * when an injected script, rogue extension, or unauthorized exfiltration target is blocked.
 * Strictly capped (4 KB), rate-limited, sanitized (zero query/hash PII), and deduped per IP.
 */
export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  const clientIp = extractClientIpFromHeaders(req.headers);

  if (await isIpBlockedDistributed(clientIp)) {
    return new NextResponse(null, { status: 204, headers });
  }

  const allowed = await checkDistributedRateLimit('csp:report', clientIp, 10, 60);
  if (!allowed) {
    return new NextResponse(null, { status: 429, headers });
  }

  const contentType = (req.headers.get('content-type') || '').toLowerCase();
  if (
    !contentType.includes('application/csp-report') &&
    !contentType.includes('application/json') &&
    !contentType.includes('application/reports+json')
  ) {
    return new NextResponse(null, { status: 415, headers });
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_CSP_REPORT_BYTES) {
    return new NextResponse(null, { status: 413, headers });
  }

  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_CSP_REPORT_BYTES) {
      return new NextResponse(null, { status: 413, headers });
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || hasForbiddenPrototypeKeys(parsed)) {
      return new NextResponse(null, { status: 400, headers });
    }

    const reportObj =
      (parsed as any)['csp-report'] && typeof (parsed as any)['csp-report'] === 'object'
        ? (parsed as any)['csp-report']
        : parsed;

    const directive = sanitizeReportField(
      reportObj['violated-directive'] || reportObj['effective-directive'] || reportObj.effectiveDirective,
      64
    );
    const blockedUri = sanitizeReportField(
      reportObj['blocked-uri'] || reportObj.blockedURL || 'unknown',
      120
    );
    const docPath = sanitizeReportField(
      reportObj['document-uri'] || reportObj.documentURL || '',
      100
    );

    if (directive && isSupabaseConfigured() && shouldLogSecurityEvent(`csp:${clientIp}:${directive}`, 120_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: clientIp,
          action: 'CSP_VIOLATION',
          details: `CSP заблокував [${directive}] -> ${blockedUri || 'inline'} (page: ${docPath || '/'}).`,
        }),
      ]);
    }
  } catch {
    return new NextResponse(null, { status: 400, headers });
  }

  return new NextResponse(null, { status: 204, headers });
}

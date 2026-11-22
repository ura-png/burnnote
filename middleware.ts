import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { extractClientIpFromHeaders } from '@/lib/client-ip';

function isIpAllowedForAdmin(ip: string): boolean {
  const raw = (process.env.ADMIN_ALLOWED_IPS || '').trim();
  if (!raw) return true; // Open when ADMIN_ALLOWED_IPS is not configured
  const allowed = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return allowed.includes(ip);
}

function isSameOriginUrl(urlValue: string | null, host: string | null): boolean {
  if (!urlValue || !host) return false;
  try {
    return new URL(urlValue).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Public /admin route is permanently removed (Spec Section 5)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
  }

  // 2. Network Gate / IP Allowlist for protected Admin routes (/security and /api/admin)
  if (pathname.startsWith('/security') || pathname.startsWith('/api/admin')) {
    const clientIp = extractClientIpFromHeaders(request.headers);
    if (!isIpAllowedForAdmin(clientIp)) {
      return pathname.startsWith('/api/')
        ? NextResponse.json({ success: false, error: 'Not Found' }, { status: 404 })
        : NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
    }
  }

  // 3. Strict CORS & Cross-Origin Request Defense for API routes
  if (pathname.startsWith('/api')) {
    const origin = request.headers.get('origin');
    const referer = request.headers.get('referer');
    const host = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || request.headers.get('host');

    // Preflight OPTIONS handling
    if (request.method === 'OPTIONS') {
      const isAllowedOrigin = isSameOriginUrl(origin, host);
      return new NextResponse(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': isAllowedOrigin && origin ? origin : request.nextUrl.origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Exempt server-to-server webhook endpoints authenticated via cryptographic HMAC signature
    const isWebhookRoute = pathname.startsWith('/api/billing/webhook/');
    const isCronRoute = pathname.startsWith('/api/cron/');

    if (request.method === 'POST' && !isWebhookRoute && !isCronRoute) {
      // If Origin header is present, it MUST strictly match the request Host
      if (origin) {
        if (!isSameOriginUrl(origin, host)) {
          return NextResponse.json(
            {
              success: false,
              error: 'Заборонено несанкціонований міжсайтовий запит (CORS / CSRF Shield Violation).',
            },
            { status: 403 }
          );
        }
      } else {
        // For browser-session-authenticated state-changing routes, also block missing Origin/Referer
        // unless same-origin Referer is present (blocks trivial cross-site form / bot POSTs)
        const requiresBrowserOrigin =
          pathname.startsWith('/api/billing/checkout') ||
          pathname.startsWith('/api/files/upload-url') ||
          pathname.startsWith('/api/auth/logout');
        if (requiresBrowserOrigin && !isSameOriginUrl(referer, host)) {
          return NextResponse.json(
            {
              success: false,
              error: 'Відсутній заголовок Origin для захищеної операції (CSRF Shield).',
            },
            { status: 403 }
          );
        }
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/security/:path*', '/api/:path*'],
};

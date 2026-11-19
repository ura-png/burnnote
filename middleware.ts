import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function extractMiddlewareIp(request: NextRequest): string {
  return (
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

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

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Public /admin route is permanently removed (Spec Section 5)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
  }

  // 2. Network Gate / IP Allowlist for protected Admin routes (/security and /api/admin)
  // NOTE: Legacy ?key=... query-parameter authentication is permanently disabled.
  if (pathname.startsWith('/security') || pathname.startsWith('/api/admin')) {
    const clientIp = extractMiddlewareIp(request);
    if (!isIpAllowedForAdmin(clientIp)) {
      return pathname.startsWith('/api/')
        ? NextResponse.json({ success: false, error: 'Not Found' }, { status: 404 })
        : NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
    }
  }

  // 3. Strict CORS & Cross-Origin Request Defense for API routes
  if (pathname.startsWith('/api')) {
    const origin = request.headers.get('origin');
    const host = request.headers.get('host');

    // Preflight OPTIONS handling
    if (request.method === 'OPTIONS') {
      let isAllowedOrigin = false;
      if (origin && host) {
        try {
          isAllowedOrigin = new URL(origin).host === host;
        } catch {
          isAllowedOrigin = false;
        }
      }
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

    // Strict Cross-Site Request Forgery / CORS defense for state-changing POST requests
    // Exempt server-to-server webhook endpoints authenticated via cryptographic HMAC signature
    const isWebhookRoute = pathname.startsWith('/api/billing/webhook/');
    if (request.method === 'POST' && origin && !isWebhookRoute) {
      try {
        const originHost = new URL(origin).host;
        if (host && originHost !== host) {
          return NextResponse.json(
            {
              success: false,
              error: 'Заборонено несанкціонований міжсайтовий запит (CORS / CSRF Shield Violation).',
            },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { success: false, error: 'Недійсний заголовок Origin (Malformed Origin Header).' },
          { status: 400 }
        );
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*', '/security/:path*', '/api/:path*'],
};

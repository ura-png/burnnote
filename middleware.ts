import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // Intercept and protect /security (admin telemetry) routes
  if (pathname.startsWith('/security')) {
    const adminSecret = process.env.ADMIN_SECRET_KEY;
    const cookieToken = request.cookies.get('burnnote_admin_token')?.value;
    const queryKey = searchParams.get('key');

    // 1. Authenticate via Query Parameter (?key=ADMIN_SECRET_KEY)
    if (adminSecret && queryKey && queryKey === adminSecret) {
      // Strip ?key= parameter to keep browser history and referrer headers clean
      const cleanUrl = new URL(request.nextUrl.pathname, request.url);
      const response = NextResponse.redirect(cleanUrl);

      response.cookies.set('burnnote_admin_token', adminSecret, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7, // 7 days session
      });

      return response;
    }

    // 2. Authenticate via existing secure HTTP-only Cookie
    if (adminSecret && cookieToken && cookieToken === adminSecret) {
      return NextResponse.next();
    }

    // 3. Allow pass-through to app/security/page.tsx, which records the
    // unauthorized breach attempt with client IP to security_logs and calls notFound() (404)
    return NextResponse.next();
  }

  // 2. Strict CORS & Cross-Origin Request Defense for API routes
  if (pathname.startsWith('/api')) {
    const origin = request.headers.get('origin');
    const host = request.headers.get('host');

    // Preflight OPTIONS handling
    if (request.method === 'OPTIONS') {
      const isAllowedOrigin = origin && host && (origin.includes(host) || origin === request.nextUrl.origin);
      return new NextResponse(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': isAllowedOrigin ? origin : request.nextUrl.origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Forwarded-For',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Strict Cross-Site Request Forgery / CORS defense for state-changing POST requests
    if (request.method === 'POST' && origin) {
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
  matcher: ['/security/:path*', '/api/:path*'],
};

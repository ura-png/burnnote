import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { extractClientIpFromHeaders, isIpAllowedForAdmin } from '@/lib/client-ip';

const BLOCKED_HTTP_METHODS = new Set([
  'TRACE',
  'TRACK',
  'CONNECT',
  'DEBUG',
  'PROPFIND',
  'PROPPATCH',
  'MKCOL',
  'COPY',
  'MOVE',
  'LOCK',
  'UNLOCK',
]);
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

const SCANNER_UA_REGEX =
  /\b(sqlmap|nikto|nmap|masscan|zgrab|nuclei|dirbuster|gobuster|ffuf|wfuzz|hydra|acunetix|nessus|openvas|burpcollaborator|havij|commix|wpscan|skipfish|paros|jaeles|feroxbuster|dalfox)\b/i;

const LINK_PREVIEW_BOT_UA_REGEX =
  /\b(TelegramBot|WhatsApp|Discordbot|Slackbot|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|SkypeUriPreview|Proofpoint|Mimecast|Google-InspectionTool|bingpreview)\b/i;

const FORBIDDEN_OVERRIDE_HEADERS = [
  'x-middleware-subrequest',
  'x-original-url',
  'x-rewrite-url',
  'x-http-method-override',
  'x-method-override',
  'x-http-method',
];

const EXPLOIT_URL_PATTERN =
  /(\$\{jndi:|%24%7bjndi:|\.\.[/\\]|\.\.;[/\\]|\.\.%2f|\.\.%5c|%c0%af|%e0%80%af|%2525|%00|<script|%3cscript|javascript:|vbscript:|on(?:error|load)\s*=|union(?:\+|%20|%09|\/\*.*?\*\/)+select|etc\/passwd|proc\/self|win\.ini|__proto__|constructor\s*\[|prototype\s*\[|\{\{.*?\}|<\%)/i;

const HONEYPOT_PATH_REGEX =
  /^\/(\.env(\..+)?|api\/\.env(\..+)?|\.git(\/.*)?|\.aws(\/.*)?|\.ssh(\/.*)?|\.htaccess|\.htpasswd|docker-compose\.ya?ml|dockerfile|swagger\.json|openapi\.json|graphql|api\/graphql|sftp-config\.json|id_rsa|id_ed25519|credentials\.json|package\.json|package-lock\.json|next\.config\.(m?js|ts)|tsconfig\.json|vercel\.json|firebase\.json|supabase\/config\.toml|web\.config|elmah\.axd|wp-login\.php|wp-admin(\/.*)?|wp-includes(\/.*)?|wp-content(\/.*)?|wp-config\.php|xmlrpc\.php|phpmyadmin(\/.*)?|pma(\/.*)?|adminer(\.php)?|phpinfo\.php|admin\.php|config\.php|backup\.(sql|zip|tar\.gz|tgz|bak)|dump\.sql|db\.sql|server-status|server-info|metrics|_debug(\/.*)?|console(\/.*)?|actuator(\/.*)?|debug\/pprof(\/.*)?|telescope(\/.*)?|solr(\/.*)?|cgi-bin(\/.*)?|\.DS_Store|vendor\/phpunit(\/.*)?|api\/(debug|config|users|keys|export|secrets|env)(\/.*)?)$/i;

function isSameOriginUrl(urlValue: string | null, host: string | null): boolean {
  if (!urlValue || !host) return false;
  try {
    return new URL(urlValue).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isServerAction = Boolean(request.headers.get('next-action'));

  // 0A. Block dangerous / legacy / WebDAV HTTP methods
  if (BLOCKED_HTTP_METHODS.has(request.method.toUpperCase())) {
    return new NextResponse(null, { status: 405 });
  }

  // 0A2. Block CL.TE / TE.CL HTTP Request Smuggling (dual Content-Length + Transfer-Encoding headers)
  if (request.headers.get('transfer-encoding') && request.headers.get('content-length')) {
    return new NextResponse('Bad Request', { status: 400 });
  }

  // 0A3. Block ASCII control-char / null-byte injection in routing & origin headers
  for (const hName of ['host', 'origin', 'referer', 'x-forwarded-host', 'forwarded']) {
    const hVal = request.headers.get(hName);
    if (hVal && CONTROL_CHAR_REGEX.test(hVal)) {
      return new NextResponse('Forbidden', { status: 403 });
    }
  }

  // 0B. Reject absurdly long URLs (prevents URL buffer / cache-key DoS)
  if (pathname.length + search.length > 2048) {
    return new NextResponse('URI Too Long', { status: 414 });
  }

  // 0C. Defense-in-depth against CVE-2025-29927 middleware subrequest spoofing & URL/method override WAF bypass headers
  for (const forbiddenHeader of FORBIDDEN_OVERRIDE_HEADERS) {
    if (request.headers.get(forbiddenHeader)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden request override header.' },
        { status: 403 }
      );
    }
  }

  // 0D. Block known automated vulnerability scanners, link-preview burners on mutations, & exploit payloads at Edge (0 DB cost)
  const userAgent = request.headers.get('user-agent') || '';
  if (userAgent.length > 1024 || SCANNER_UA_REGEX.test(userAgent)) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  if (
    STATE_CHANGING_METHODS.has(request.method.toUpperCase()) &&
    pathname.toLowerCase().startsWith('/api/notes') &&
    LINK_PREVIEW_BOT_UA_REGEX.test(userAgent)
  ) {
    return NextResponse.json(
      { success: false, error: 'Link-preview bots are not permitted to access secrets.' },
      { status: 403 }
    );
  }

  const fullTarget = `${pathname}${search}`;
  let decodedTarget = fullTarget;
  try {
    // Decode up to 2 passes so partial/mixed/double URL-encoded exploits ($%7Bjndi:, %252e%252e%252f) cannot bypass
    decodedTarget = decodeURIComponent(fullTarget);
    if (decodedTarget.includes('%')) {
      decodedTarget = decodeURIComponent(decodedTarget);
    }
  } catch {}
  if (EXPLOIT_URL_PATTERN.test(fullTarget) || EXPLOIT_URL_PATTERN.test(decodedTarget)) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  // 0E. Active Honeypot Trap: rewrite classic exploit scanner & human-recon probes to instant-ban trap handler
  // Check both raw & decoded/normalized pathname so `/%2eenv` or `//.env` cannot slip past
  const normalizedPath = pathname.replace(/\/+/g, '/');
  let decodedPathOnly = normalizedPath;
  try {
    decodedPathOnly = decodeURIComponent(normalizedPath).replace(/\/+/g, '/');
  } catch {}
  if (HONEYPOT_PATH_REGEX.test(normalizedPath) || HONEYPOT_PATH_REGEX.test(decodedPathOnly)) {
    const trapUrl = new URL('/api/security/trap', request.url);
    trapUrl.searchParams.set('path', decodedPathOnly);
    return NextResponse.rewrite(trapUrl);
  }

  // 0F. Block Next.js Image Optimization endpoint (unused; closes image proxy DoS/RCE surface)
  const lowerPath = pathname.toLowerCase();
  if (lowerPath === '/_next/image' || lowerPath.startsWith('/_next/image/')) {
    return new NextResponse(null, { status: 404 });
  }

  // 1. Public /admin route is permanently removed (Spec Section 5)
  if (lowerPath === '/admin' || lowerPath.startsWith('/admin/')) {
    return NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
  }

  // 2. Network Gate / IP Allowlist for protected Admin routes (/security and /api/admin)
  if (lowerPath.startsWith('/security') || lowerPath.startsWith('/api/admin')) {
    const clientIp = extractClientIpFromHeaders(request.headers);
    if (!isIpAllowedForAdmin(clientIp)) {
      return lowerPath.startsWith('/api/') || isServerAction
        ? NextResponse.json({ success: false, error: 'Not Found' }, { status: 404 })
        : NextResponse.rewrite(new URL('/not-found', request.url), { status: 404 });
    }
  }

  // 3. Strict CORS & Cross-Origin Request Defense for API routes AND Next.js Server Actions (`Next-Action`)
  if (lowerPath.startsWith('/api') || isServerAction) {
    const origin = request.headers.get('origin');
    const referer = request.headers.get('referer');
    // Prioritize the browser-forbidden `host` header over `x-forwarded-host` so an attacker
    // cannot forge `X-Forwarded-Host: evil.com` to match `Origin: https://evil.com`
    const host =
      request.headers.get('host')?.trim() ||
      request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
      null;

    // Preflight OPTIONS handling for /api
    if (request.method === 'OPTIONS' && lowerPath.startsWith('/api')) {
      const isAllowedOrigin = isSameOriginUrl(origin, host);
      return new NextResponse(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin':
            isAllowedOrigin && origin ? origin : request.nextUrl.origin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    // Exempt server-to-server webhook & cron endpoints authenticated via cryptographic HMAC / Bearer secret
    const isWebhookRoute =
      lowerPath.startsWith('/api/billing/webhook/') ||
      lowerPath === '/api/autoposter/webhook';
    const isCronRoute = lowerPath.startsWith('/api/cron/');
    const isCspReportRoute = lowerPath === '/api/security/csp-report';

    // Cross-Site XS-Leaks / JSON Timing Probe Shield on private GET & HEAD /api/* endpoints
    const reqMethod = request.method.toUpperCase();
    if ((reqMethod === 'GET' || reqMethod === 'HEAD') && !isCronRoute) {
      const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
      const isPrivateGetApi =
        lowerPath.startsWith('/api/admin/') ||
        lowerPath === '/api/auth/session' ||
        lowerPath === '/api/billing/status' ||
        lowerPath === '/api/security/challenge';
      if (isPrivateGetApi && secFetchSite === 'cross-site') {
        return NextResponse.json(
          { success: false, error: 'Cross-site access to private API endpoint is forbidden (403).' },
          { status: 403 }
        );
      }
    }

    if (STATE_CHANGING_METHODS.has(request.method.toUpperCase()) && !isWebhookRoute && !isCronRoute && !isCspReportRoute) {
      const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
      if (secFetchSite === 'cross-site') {
        return NextResponse.json(
          {
            success: false,
            error:
              'Заборонено несанкціонований міжсайтовий запит (CORS / CSRF Shield Violation).',
          },
          { status: 403 }
        );
      }

      if (origin) {
        if (!isSameOriginUrl(origin, host)) {
          return NextResponse.json(
            {
              success: false,
              error:
                'Заборонено несанкціонований міжсайтовий запит (CORS / CSRF Shield Violation).',
            },
            { status: 403 }
          );
        }
      } else {
        const requiresBrowserOrigin =
          isServerAction ||
          lowerPath.startsWith('/api/admin/auth') ||
          lowerPath.startsWith('/api/billing/checkout') ||
          lowerPath.startsWith('/api/files/upload-url') ||
          lowerPath.startsWith('/api/files/download') ||
          lowerPath.startsWith('/api/auth/logout') ||
          lowerPath.startsWith('/api/auth/login') ||
          lowerPath.startsWith('/api/auth/signup') ||
          lowerPath.startsWith('/api/auth/reset-password') ||
          lowerPath.startsWith('/api/auth/resend-verification');
        if (requiresBrowserOrigin && !isSameOriginUrl(referer, host) && secFetchSite !== 'same-origin') {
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
  // Strictly exclude ONLY known static asset & crawler metadata routes (never arbitrary `*.png/*.svg` on dynamic routes like `/n/[id]`)
  matcher: ['/((?!_next/static|favicon\\.ico$|icon\\.svg$|manifest\\.webmanifest$|robots\\.txt$|sitemap\\.xml$|opengraph-image$|twitter-image$).*)'],
};

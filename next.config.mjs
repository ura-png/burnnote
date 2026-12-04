/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production';

// Pin CSP connect-src strictly to our configured Supabase project origin (never arbitrary *.supabase.co or server-only Upstash)
let pinnedSupabaseOrigin = 'https://*.supabase.co';
try {
  const rawSupabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (rawSupabaseUrl && !rawSupabaseUrl.includes('placeholder')) {
    const parsed = new URL(rawSupabaseUrl);
    if (parsed.protocol === 'https:') {
      pinnedSupabaseOrigin = parsed.origin;
    }
  }
} catch {}

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  images: {
    // Permanently disable Next.js Image Optimization API (/_next/image) to eliminate SSRF/DoS/RCE/cache-exhaustion attack surface
    unoptimized: true,
  },
  redirects: async () => [
    {
      source: "/login",
      destination: "/auth/login",
      permanent: false,
    },
    {
      source: "/register",
      destination: "/auth/register",
      permanent: false,
    },
    {
      source: "/signup",
      destination: "/auth/register",
      permanent: false,
    },
    {
      source: "/contact",
      destination: "/about#contact",
      permanent: false,
    },
  ],
  webpack: (config, { dev }) => {
    if (dev) {
      // Disable persistent filesystem cache in dev on Windows to prevent packFile corruption
      config.cache = false;
    }
    return config;
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
    serverComponentsExternalPackages: ["@supabase/supabase-js", "@supabase/ssr"],
  },
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        {
          key: "X-Content-Type-Options",
          value: "nosniff",
        },
        {
          key: "X-Frame-Options",
          value: "DENY",
        },
        {
          key: "X-XSS-Protection",
          value: "1; mode=block",
        },
        {
          key: "Referrer-Policy",
          value: "no-referrer",
        },
        {
          key: "X-DNS-Prefetch-Control",
          value: "off",
        },
        {
          key: "X-Permitted-Cross-Domain-Policies",
          value: "none",
        },
        {
          key: "X-Download-Options",
          value: "noopen",
        },
        {
          key: "Origin-Agent-Cluster",
          value: "?1",
        },
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
        {
          key: "Permissions-Policy",
          value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=(), midi=(), display-capture=(), screen-wake-lock=(), magnetometer=(), gyroscope=(), accelerometer=(), autoplay=(), picture-in-picture=(), browsing-topics=(), interest-cohort=()",
        },
        {
          key: "Cross-Origin-Opener-Policy",
          value: "same-origin",
        },
        {
          key: "Cross-Origin-Resource-Policy",
          value: "same-origin",
        },
        {
          key: "Content-Security-Policy",
          value: [
            "default-src 'self'",
            isProd ? "script-src 'self' 'unsafe-inline'" : "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "font-src 'self' data:",
            `connect-src 'self' ${pinnedSupabaseOrigin}`,
            "object-src 'none'",
            "worker-src 'none'",
            "media-src 'none'",
            "child-src 'none'",
            "frame-src 'none'",
            "manifest-src 'self'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
            "report-uri /api/security/csp-report",
            ...(isProd ? ["upgrade-insecure-requests"] : []),
          ].join("; "),
        },
      ],
    },
    {
      source: "/api/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
        },
        {
          key: "Pragma",
          value: "no-cache",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/n/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
        },
        {
          key: "Pragma",
          value: "no-cache",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/security/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, max-age=0",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/auth/:path*",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, max-age=0",
        },
        {
          key: "Pragma",
          value: "no-cache",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/created",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, max-age=0",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/burned",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, max-age=0",
        },
        {
          key: "X-Robots-Tag",
          value: "noindex, nofollow, noarchive",
        },
      ],
    },
    {
      source: "/request",
      headers: [
        {
          key: "Cache-Control",
          value: "no-store, no-cache, must-revalidate, max-age=0",
        },
        {
          key: "Pragma",
          value: "no-cache",
        },
      ],
    },
    {
      source: "/opengraph-image",
      headers: [
        {
          key: "Cross-Origin-Resource-Policy",
          value: "cross-origin",
        },
      ],
    },
    {
      source: "/twitter-image",
      headers: [
        {
          key: "Cross-Origin-Resource-Policy",
          value: "cross-origin",
        },
      ],
    },
    {
      source: "/icon.svg",
      headers: [
        {
          key: "Cross-Origin-Resource-Policy",
          value: "cross-origin",
        },
      ],
    },
    {
      source: "/favicon.ico",
      headers: [
        {
          key: "Cross-Origin-Resource-Policy",
          value: "cross-origin",
        },
      ],
    },
    {
      source: "/manifest.webmanifest",
      headers: [
        {
          key: "Cross-Origin-Resource-Policy",
          value: "cross-origin",
        },
      ],
    },
  ],
};

export default nextConfig;

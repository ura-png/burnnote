import type { MetadataRoute } from 'next';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getConfiguredProductionOrigin();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/about', '/request', '/trust', '/compare', '/guides', '/tools/password-generator', '/pricing', '/privacy'],
        disallow: ['/n/', '/api/', '/admin', '/created', '/burned', '/auth/'],
      },
    ],
    host: baseUrl,
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

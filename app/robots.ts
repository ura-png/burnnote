import type { MetadataRoute } from 'next';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getConfiguredProductionOrigin();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/trust', '/compare', '/guides', '/tools/password-generator', '/pricing', '/privacy'],
        disallow: ['/n/', '/api/', '/admin', '/created', '/burned', '/auth/', '/request'],
      },
    ],
    host: baseUrl,
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

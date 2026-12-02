import type { MetadataRoute } from 'next';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getConfiguredProductionOrigin();

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/trust', '/compare', '/guides', '/pricing', '/privacy'],
        disallow: ['/n/', '/api/', '/security', '/admin', '/created', '/burned', '/auth/', '/request'],
      },
    ],
    host: baseUrl,
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

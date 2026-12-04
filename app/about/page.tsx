import type { Metadata } from 'next';
import AboutClient from '@/components/AboutClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'About & Contact',
  description:
    'Why BurnNote exists, our transparent business model (free core forever, zero ads or data selling), and how to contact support or report security issues.',
  alternates: {
    canonical: '/about',
  },
  openGraph: {
    title: 'About & Contact | BurnNote',
    description:
      'Learn about BurnNote, our Zero-Knowledge model, free tier guarantees, and direct security & support contacts.',
    url: '/about',
  },
};

export default function AboutPage() {
  const origin = getConfiguredProductionOrigin();
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'About', item: `${origin}/about` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <AboutClient />
    </>
  );
}

import type { Metadata } from 'next';
import CompareClient from '@/components/CompareClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'BurnNote vs Privnote vs OneTimeSecret — Best Zero-Knowledge Alternative',
  description:
    'Technical comparison of BurnNote vs Privnote and OneTimeSecret: client-side AES-256-GCM v4 + AAD, length-hiding padding, Split-Key 2FA, encrypted files up to 250 MB, and live browser verification.',
  alternates: {
    canonical: '/compare',
  },
  openGraph: {
    title: 'BurnNote vs Privnote vs OneTimeSecret — Technical Comparison',
    description:
      'Compare client-side Zero-Knowledge encryption, bot-preview protection, Split-Key 2FA, and encrypted file sharing.',
    url: '/compare',
  },
};

export default function ComparePage() {
  const origin = getConfiguredProductionOrigin();
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Compare', item: `${origin}/compare` },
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
      <CompareClient />
    </>
  );
}

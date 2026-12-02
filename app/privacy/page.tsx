import type { Metadata } from 'next';
import PrivacyPolicyClient from '@/components/PrivacyPolicyClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'Privacy Policy & Zero-Logging Cookie Inventory',
  description:
    'Transparent Zero-Knowledge privacy policy and complete cookie & browser storage inventory for BurnNote. Zero ad trackers, zero plaintext logs, atomic SQL DELETE.',
  alternates: {
    canonical: '/privacy',
  },
  openGraph: {
    title: 'Privacy Policy & Zero-Logging Inventory | BurnNote',
    description:
      'Every cookie and browser storage key used by BurnNote listed openly. Zero ad networks, zero plaintext retention.',
    url: '/privacy',
  },
};

export default function PrivacyPage() {
  const origin = getConfiguredProductionOrigin();
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Privacy Policy', item: `${origin}/privacy` },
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
      <PrivacyPolicyClient />
    </>
  );
}

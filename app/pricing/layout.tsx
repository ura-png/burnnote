import type { Metadata } from 'next';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'Pricing — Free, Pro & Enterprise Zero-Knowledge Plans',
  description:
    'Transparent BurnNote plans: Free forever for one-time notes, Pro for 100k chars & 50 MB encrypted files, Enterprise for 500k chars & 250 MB files. Privacy-first crypto payments with zero auto-renewals.',
  alternates: {
    canonical: '/pricing',
  },
  openGraph: {
    title: 'BurnNote Pricing — Free, Pro & Enterprise Plans',
    description:
      'Encrypt notes and files up to 250 MB with client-side AES-256-GCM. No stored bank cards, no auto-renewals.',
    url: '/pricing',
  },
};

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  const origin = getConfiguredProductionOrigin();
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Pricing', item: `${origin}/pricing` },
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
      {children}
    </>
  );
}

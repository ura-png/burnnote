import type { Metadata } from 'next';
import PasswordGeneratorClient from '@/components/PasswordGeneratorClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'Strong Password Generator (WebCrypto CSPRNG) — Free Online Tool',
  description:
    'Generate cryptographically strong passwords locally in your browser using WebCrypto CSPRNG (0 bytes sent to server). Check entropy bits and send via a self-destructing BurnNote link in 1 click.',
  keywords: [
    'password generator',
    'strong password generator',
    'secure password generator online',
    'webcrypto password generator',
    'генератор паролів онлайн',
    'генератор надійних паролів',
    'generator haseł online',
    'passwort generator sicher',
  ],
  alternates: {
    canonical: '/tools/password-generator',
  },
  openGraph: {
    title: 'Strong Password Generator (WebCrypto CSPRNG) | BurnNote',
    description:
      'Generate cryptographically random passwords 100% locally in your browser and send them as self-destructing one-time notes in 1 click.',
    url: '/tools/password-generator',
  },
};

export default function PasswordGeneratorPage() {
  const origin = getConfiguredProductionOrigin();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Password Generator',
            item: `${origin}/tools/password-generator`,
          },
        ],
      },
      {
        '@type': 'WebApplication',
        name: 'BurnNote WebCrypto Password Generator',
        url: `${origin}/tools/password-generator`,
        applicationCategory: 'SecurityApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Does BurnNote ever see or log passwords generated here?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. Generation runs 100% locally in your browser using window.crypto.getRandomValues() and works even offline.',
            },
          },
          {
            '@type': 'Question',
            name: 'How is this different from Math.random() password generators?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Math.random() is predictable and unsuitable for security. BurnNote uses OS-backed CSPRNG entropy with unbiased rejection sampling.',
            },
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <PasswordGeneratorClient />
    </>
  );
}

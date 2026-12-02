import type { Metadata } from 'next';
import TrustCenterClient from '@/components/TrustCenterClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'Trust & Verification Center — Live Zero-Knowledge Proof',
  description:
    'Verify BurnNote Zero-Knowledge encryption live in your browser. Interactive AES-256-GCM v4 sandbox, offline proof, standalone WebCrypto verifier, live HTTP security header audit, and honest threat model.',
  alternates: {
    canonical: '/trust',
  },
  openGraph: {
    title: 'Trust & Verification Center — BurnNote Zero-Knowledge Proof',
    description:
      'Do not take our word for it: test AES-256-GCM v4 encryption locally, inspect live HTTP headers, and verify our zero-knowledge math.',
    url: '/trust',
  },
};

export default function TrustPage() {
  const origin = getConfiguredProductionOrigin();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Trust & Verification', item: `${origin}/trust` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Can BurnNote developers or admins read my notes?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. Encryption runs inside your browser via the native Web Crypto API before anything is transmitted. The 256-bit key lives only in the URL #fragment, which browsers never send to the server.',
            },
          },
          {
            '@type': 'Question',
            name: 'What happens if hackers steal your entire database?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'They only obtain temporary, unopened v4 AES-256-GCM ciphertexts with length-hiding padding and zero decryption keys. Already-read notes have already been permanently removed via atomic SQL DELETE.',
            },
          },
          {
            '@type': 'Question',
            name: 'Will Telegram, Slack, or Discord link previews burn my note?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. Edge WAF blocks known preview bots on note mutations, and notes are never consumed on simple GET requests — the recipient must explicitly click Decrypt & Read Note on the Shield Gate screen.',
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
      <TrustCenterClient />
    </>
  );
}

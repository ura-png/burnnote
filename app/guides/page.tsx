import type { Metadata } from 'next';
import GuidesClient from '@/components/GuidesClient';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

export const metadata: Metadata = {
  title: 'How to Share Passwords, .env Files & API Keys Securely — Guides',
  description:
    'Step-by-step zero-knowledge security guides: sharing .env files and API keys safely, two-channel Split-Key 2FA, requesting credentials from clients, and stopping link-preview bots.',
  alternates: {
    canonical: '/guides',
  },
  openGraph: {
    title: 'How to Share Passwords, .env Files & API Keys Securely | BurnNote',
    description:
      'Practical playbooks for developers and teams to send one-time encrypted secrets without leaving traces in Slack, Telegram, or Email.',
    url: '/guides',
  },
};

export default function GuidesPage() {
  const origin = getConfiguredProductionOrigin();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'BurnNote', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'Guides', item: `${origin}/guides` },
        ],
      },
      {
        '@type': 'HowTo',
        name: 'How to share a .env file or password securely with BurnNote',
        description:
          'Encrypt sensitive credentials locally in your browser with AES-256-GCM and send a self-destructing one-time link.',
        step: [
          {
            '@type': 'HowToStep',
            name: 'Paste your secret or attach a file',
            text: 'Open BurnNote and switch to Plain Text or Code/.env mode. Paste your credentials or attach an encrypted file.',
          },
          {
            '@type': 'HowToStep',
            name: 'Encrypt locally in your browser',
            text: 'Click Create Self-Destructing Note. Your browser encrypts the payload with AES-256-GCM v4 and keeps the 256-bit key in the URL #fragment.',
          },
          {
            '@type': 'HowToStep',
            name: 'Share the one-time link or use Split-Key 2FA',
            text: 'Send the link to your recipient. Once read, the encrypted record is permanently deleted from the server.',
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
      <GuidesClient />
    </>
  );
}

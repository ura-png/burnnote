import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Request a Secret Securely',
  description:
    'Generate a zero-knowledge secret request link so a client or teammate can send you a password or API key encrypted in their browser.',
  alternates: {
    canonical: '/request',
  },
  openGraph: {
    title: 'Request a Secret Securely | BurnNote',
    description:
      'Generate a zero-knowledge secret request link so a client or teammate can send you a password or API key encrypted in their browser.',
    url: '/request',
  },
};

export default function RequestLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

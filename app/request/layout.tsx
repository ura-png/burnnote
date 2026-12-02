import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Request a Secret Securely',
  description:
    'Generate a zero-knowledge secret request link so a client or teammate can send you a password or API key encrypted in their browser.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
  },
};

export default function RequestLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

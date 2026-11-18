import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'BurnNote — Confidential Self-Destructing Secret',
  description: 'An encrypted zero-knowledge note sealed with client-side AES-256-GCM.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      'max-video-preview': -1,
      'max-image-preview': 'none',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: 'BurnNote — Encrypted Secret Link',
    description: 'This secret self-destructs immediately upon opening.',
  },
};

export default function NoteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

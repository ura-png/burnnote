import type { Metadata, Viewport } from 'next';
import './globals.css';
import Navbar from '@/components/Navbar';
import CyberBackground from '@/components/CyberBackground';
import Footer from '@/components/Footer';
import { ThemeProvider } from '@/context/ThemeContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { AuthProvider } from '@/context/AuthContext';
import { ModalProvider } from '@/context/ModalContext';
import AuthModal from '@/components/AuthModal';
import AccountModal from '@/components/AccountModal';
import CheckoutModal from '@/components/CheckoutModal';
import ProGateModal from '@/components/ProGateModal';
import CommandPalette from '@/components/CommandPalette';
import TermsModal from '@/components/TermsModal';
import SecurityArchitectureModal from '@/components/SecurityArchitectureModal';
import VisitTracker from '@/components/VisitTracker';
import { Analytics } from '@vercel/analytics/react';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'BurnNote — Ephemeral Zero-Knowledge Secrets & .env Sharing for Developers',
  description:
    'Client-side encrypted self-destructing notes, .env files, and API tokens. AES-256-GCM browser encryption, zero server knowledge, instant obliteration upon read.',
  keywords: [
    'burn note',
    'self-destructing notes',
    'zero-knowledge encryption',
    'AES-256-GCM',
    'share env file securely',
    'secret sharing for developers',
    'ephemeral credentials',
    'burn after reading',
  ],
  authors: [{ name: 'BurnNote Security Team' }],
  openGraph: {
    title: 'BurnNote — Ephemeral Zero-Knowledge Secrets for Developers',
    description:
      'Share API keys, database credentials, and .env files safely. End-to-end encrypted in your browser and obliterated on read.',
    type: 'website',
    locale: 'en_US',
    siteName: 'BurnNote',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BurnNote — Zero-Knowledge Self-Destructing Notes',
    description: 'Share API keys, database credentials, and .env files safely. Obliterated after read.',
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('burnnote_astryx_theme');var m=(s==='dark'||s==='light')?s:'light';var r=document.documentElement;r.dataset.theme=m;r.dataset.astryxTheme='neutral';r.style.colorScheme=m;if(m==='dark'){r.classList.add('dark');}else{r.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-astryx-theme="neutral"
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          referrerPolicy="no-referrer"
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen min-h-[100dvh] bg-[var(--color-background-body)] text-[var(--color-text-primary)] font-sans antialiased flex flex-col">
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <ModalProvider>
                <CyberBackground />

                {/* Global Navigation */}
                <Navbar />

                {/* Main Application Container */}
                <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-10 lg:py-12">
                  {children}
                </main>

                {/* Modals & Command Palette */}
                <AuthModal />
                <AccountModal />
                <CheckoutModal />
                <ProGateModal />
                <CommandPalette />
                <TermsModal />
                <SecurityArchitectureModal />

                {/* Editorial Footer */}
                <Footer />
                <VisitTracker />
                <Analytics />
              </ModalProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

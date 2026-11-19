import type { Metadata, Viewport } from 'next';
import { Figtree, Inter, JetBrains_Mono } from 'next/font/google';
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

const figtree = Figtree({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-figtree',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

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

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('burnnote_astryx_theme');var m=(s==='dark'||s==='light')?s:'light';var r=document.documentElement;r.dataset.theme=m;r.dataset.astryxTheme='astryx';r.style.colorScheme=m;if(m==='dark'){r.classList.add('dark');}else{r.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      data-astryx-theme="astryx"
      className={`${figtree.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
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
                <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-10 lg:py-14">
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
              </ModalProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

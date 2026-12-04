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
import GlobalModals from '@/components/GlobalModals';
import VisitTracker from '@/components/VisitTracker';
import { getConfiguredProductionOrigin } from '@/lib/app-url';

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

const SITE_ORIGIN = getConfiguredProductionOrigin();
const GOOGLE_VERIFICATION =
  (process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || 'zBpH-_hOwibPDrj6S2XDmCzYqDievPvwQTdk6nWzWNw').trim() ||
  undefined;
const BING_VERIFICATION = (process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || '').trim() || undefined;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F1F1F1' },
    { media: '(prefers-color-scheme: dark)', color: '#1B1B1B' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  applicationName: 'BurnNote',
  title: {
    default: 'BurnNote — Zero-Knowledge Self-Destructing Notes & Encrypted .env Sharing',
    template: '%s | BurnNote',
  },
  description:
    'Send self-destructing notes, passwords, API keys, .env files, and encrypted attachments up to 250 MB. Client-side AES-256-GCM browser encryption, zero server knowledge, permanent deletion after reading.',
  keywords: [
    'burn note',
    'BurnNote',
    'self-destructing notes',
    'burn after reading',
    'privnote alternative',
    'onetimesecret alternative',
    'zero-knowledge encryption',
    'AES-256-GCM',
    'share password securely',
    'share env file securely',
    'one-time secret link',
    'encrypted file sharing',
    'самознищувані нотатки',
    'одноразова записка',
    'передати пароль безпечно',
    'аналог privnote',
    'зашифровані нотатки',
    'samozniszczalne notatki',
    'selbstzerstörende notizen',
  ],
  authors: [{ name: 'BurnNote Security Team', url: SITE_ORIGIN }],
  creator: 'BurnNote',
  publisher: 'BurnNote',
  category: 'Security',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icon.svg',
  },
  alternates: {
    canonical: '/',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  ...(GOOGLE_VERIFICATION || BING_VERIFICATION
    ? {
        verification: {
          ...(GOOGLE_VERIFICATION ? { google: GOOGLE_VERIFICATION } : {}),
          ...(BING_VERIFICATION ? { other: { 'msvalidate.01': BING_VERIFICATION } } : {}),
        },
      }
    : {}),
  openGraph: {
    title: 'BurnNote — Zero-Knowledge Self-Destructing Notes & Encrypted .env Sharing',
    description:
      'Share passwords, API keys, .env files, and encrypted attachments up to 250 MB safely. Encrypted locally in your browser with AES-256-GCM and permanently deleted on read.',
    url: '/',
    type: 'website',
    locale: 'en_US',
    alternateLocale: ['uk_UA', 'pl_PL', 'de_DE'],
    siteName: 'BurnNote',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'BurnNote — Zero-Knowledge Self-Destructing Notes',
    description:
      'Share passwords, API keys, and .env files safely. Client-side AES-256-GCM encrypted and obliterated after reading.',
  },
};

const SITE_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'BurnNote',
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/icon.svg`,
      sameAs: ['https://github.com/ura-png/burnnote'],
      email: 'burnnote.support@proton.me',
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'security and support',
        email: 'burnnote.support@proton.me',
        availableLanguage: ['English', 'Ukrainian', 'Polish', 'German'],
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: SITE_ORIGIN,
      name: 'BurnNote',
      alternateName: ['burnnote', 'Burn Note', 'BurnNote Vault'],
      description:
        'Zero-knowledge client-side encrypted self-destructing notes and secure .env / file sharing.',
      inLanguage: ['en', 'uk', 'pl', 'de'],
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_ORIGIN}/#app`,
      name: 'BurnNote',
      url: SITE_ORIGIN,
      isAccessibleForFree: true,
      applicationCategory: 'SecurityApplication',
      operatingSystem: 'Web, Windows, macOS, Linux, iOS, Android',
      browserRequirements: 'Requires Web Crypto API (HTTPS)',
      description:
        'Client-side AES-256-GCM v4 encrypted self-destructing notes, passwords, .env files, and encrypted attachments up to 250 MB with atomic deletion after reading.',
      featureList: [
        'Client-side AES-256-GCM v4 + AAD browser encryption',
        'RFC 3986 URL #fragment key isolation (never sent to server)',
        'CSPRNG length-hiding padding (512B+)',
        'PBKDF2-SHA256 (600,000 iterations) dual-key password lock',
        'Two-Channel Split-Key 2FA delivery mode',
        'Shield Gate protection against Telegram/Slack/Discord preview bots',
        'Encrypted binary BNF4 file attachments up to 250 MB',
        'Atomic SQL DELETE permanent destruction on read',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Free',
          price: '0',
          priceCurrency: 'USD',
        },
        {
          '@type': 'Offer',
          name: 'Pro (30 days)',
          price: '4.99',
          priceCurrency: 'USD',
        },
        {
          '@type': 'Offer',
          name: 'Enterprise (30 days)',
          price: '19.99',
          priceCurrency: 'USD',
        },
      ],
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    },
  ],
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
      className={`${figtree.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(SITE_JSON_LD).replace(/</g, '\\u003c'),
          }}
        />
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

                {/* Lazy-loaded Modals & Command Palette */}
                <GlobalModals />

                {/* Editorial Footer */}
                <Footer />
                <VisitTracker />
              </ModalProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

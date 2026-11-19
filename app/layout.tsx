import type { Metadata } from 'next';
import './globals.css';
import Navbar from '@/components/Navbar';
import CyberBackground from '@/components/CyberBackground';
import Footer from '@/components/Footer';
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

export const metadata: Metadata = {
  title: 'BurnNote — Ephemeral Zero-Knowledge Secrets & .env Sharing for Developers',
  description:
    'Military-grade client-side encrypted self-destructing notes, .env files, and API tokens. AES-256-GCM browser encryption, zero server knowledge, instant obliteration upon read.',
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090A0F] text-zinc-100 antialiased flex flex-col selection:bg-[#00FF87]/25 selection:text-[#00FF87]">
        <LanguageProvider>
          <AuthProvider>
            <ModalProvider>
              {/* Dynamic Developer Micro-Grid & Spotlights */}
              <CyberBackground />

              {/* Global Navigation */}
              <Navbar />

              {/* Main Application Container */}
              <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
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

              {/* Modern Production Footer */}
              <Footer />
            </ModalProvider>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}

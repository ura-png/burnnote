'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';

const AuthModal = dynamic(() => import('@/components/AuthModal'), { ssr: false });
const AccountModal = dynamic(() => import('@/components/AccountModal'), { ssr: false });
const CheckoutModal = dynamic(() => import('@/components/CheckoutModal'), { ssr: false });
const ProGateModal = dynamic(() => import('@/components/ProGateModal'), { ssr: false });
const CommandPalette = dynamic(() => import('@/components/CommandPalette'), { ssr: false });
const TermsModal = dynamic(() => import('@/components/TermsModal'), { ssr: false });
const SecurityArchitectureModal = dynamic(
  () => import('@/components/SecurityArchitectureModal'),
  { ssr: false }
);

/**
 * Lazy-loaded global modal host: avoids shipping modal JS & framer-motion trees
 * in the initial bundle until a user explicitly opens a modal.
 */
export default function GlobalModals() {
  const {
    isAuthModalOpen,
    isAccountModalOpen,
    isCheckoutModalOpen,
    isProGateModalOpen,
  } = useAuth();
  const { isCommandPaletteOpen, isTermsOpen, isSecurityArchOpen } = useModals();

  return (
    <>
      {isAuthModalOpen && <AuthModal />}
      {isAccountModalOpen && <AccountModal />}
      {isCheckoutModalOpen && <CheckoutModal />}
      {isProGateModalOpen && <ProGateModal />}
      {isCommandPaletteOpen && <CommandPalette />}
      {isTermsOpen && <TermsModal />}
      {isSecurityArchOpen && <SecurityArchitectureModal />}
    </>
  );
}

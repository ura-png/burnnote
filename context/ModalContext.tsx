'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { acceptTermsAction } from '@/app/actions';

interface ModalContextType {
  isCommandPaletteOpen: boolean;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  toggleCommandPalette: () => void;

  isTermsOpen: boolean;
  isTermsGate: boolean;
  openTerms: () => void;
  openTermsGate: () => void;
  closeTerms: () => void;
  acceptTermsGate: () => void;

  isSecurityArchOpen: boolean;
  openSecurityArch: () => void;
  closeSecurityArch: () => void;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export const TERMS_STORAGE_KEY = 'burnnote_terms_accepted_v1';

export function ModalProvider({ children }: { children: React.ReactNode }) {
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isTermsGate, setIsTermsGate] = useState(false);
  const [isSecurityArchOpen, setIsSecurityArchOpen] = useState(false);

  const openCommandPalette = useCallback(() => setIsCommandPaletteOpen(true), []);
  const closeCommandPalette = useCallback(() => setIsCommandPaletteOpen(false), []);
  const toggleCommandPalette = useCallback(() => setIsCommandPaletteOpen((prev) => !prev), []);

  // Normal view mode (via footer or command palette)
  const openTerms = useCallback(() => {
    setIsTermsGate(false);
    setIsTermsOpen(true);
  }, []);

  // Mandatory legal gate mode (first visit on '/')
  const openTermsGate = useCallback(() => {
    setIsTermsGate(true);
    setIsTermsOpen(true);
  }, []);

  const closeTerms = useCallback(() => {
    // Cannot close if gate is active
    if (isTermsGate) return;
    setIsTermsOpen(false);
  }, [isTermsGate]);

  const acceptTermsGate = useCallback(async () => {
    try {
      localStorage.setItem(TERMS_STORAGE_KEY, 'true');
    } catch {}
    // Wait for HMAC-signed HttpOnly cookie on server so immediate note creation never re-triggers the gate
    try {
      await acceptTermsAction();
    } catch {}
    setIsTermsGate(false);
    setIsTermsOpen(false);
  }, []);

  // Silently sync server-side HttpOnly Terms cookie for returning users who already accepted
  useEffect(() => {
    try {
      if (localStorage.getItem(TERMS_STORAGE_KEY) === 'true') {
        acceptTermsAction().catch(() => {});
      }
    } catch {}
  }, []);

  const openSecurityArch = useCallback(() => setIsSecurityArchOpen(true), []);
  const closeSecurityArch = useCallback(() => setIsSecurityArchOpen(false), []);

  // Global Hotkey: Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleCommandPalette();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleCommandPalette]);

  return (
    <ModalContext.Provider
      value={{
        isCommandPaletteOpen,
        openCommandPalette,
        closeCommandPalette,
        toggleCommandPalette,
        isTermsOpen,
        isTermsGate,
        openTerms,
        openTermsGate,
        closeTerms,
        acceptTermsGate,
        isSecurityArchOpen,
        openSecurityArch,
        closeSecurityArch,
      }}
    >
      {children}
    </ModalContext.Provider>
  );
}

export function useModals() {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModals must be used within a ModalProvider');
  }
  return context;
}

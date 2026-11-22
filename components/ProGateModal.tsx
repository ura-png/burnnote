'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Crown, Zap, ShieldAlert, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';

export default function ProGateModal() {
  const { isProGateModalOpen, closeProGateModal, proGateReason, openCheckoutModal } = useAuth();
  const { t } = useLanguage();

  React.useEffect(() => {
    if (!isProGateModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeProGateModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProGateModalOpen, closeProGateModal]);

  if (!isProGateModalOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closeProGateModal();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-md astryx-popover p-5 sm:p-8 space-y-5 sm:space-y-6 max-h-[90dvh] overflow-y-auto overscroll-contain"
        >
          <button
            onClick={closeProGateModal}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-[12px] bg-[var(--color-brand-bg)] border border-[var(--color-brand-border)] text-[var(--color-brand)] flex items-center justify-center">
              <Crown className="w-5 h-5" />
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-brand-text)]">
                {t.proGate.title}
              </span>
              <h3 className="text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
                {t.proGate.unlockModalTitle}
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                {t.proGate.desc}
              </p>
            </div>
          </div>

          {/* Reason Box */}
          <div className="p-3.5 rounded-[12px] astryx-badge-warning text-xs flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{proGateReason || t.proGate.reasonPassword}</span>
          </div>

          {/* Feature Highlights */}
          <div className="astryx-panel p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">{t.proGate.labelDestruction}</span>
              <span className="font-semibold text-[var(--color-text-primary)]">
                {t.proGate.highlightBurn}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">{t.proGate.labelPassword}</span>
              <span className="font-semibold text-[var(--color-text-primary)]">
                {t.proGate.highlightPassword}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">{t.proGate.labelTtl}</span>
              <span className="font-semibold text-[var(--color-text-primary)]">
                {t.proGate.highlightTtl}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">{t.proGate.labelChars}</span>
              <span className="font-semibold text-[var(--color-text-primary)]">
                {t.proGate.highlightChars}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-text-secondary)]">{t.proGate.labelFile}</span>
              <span className="font-semibold text-[var(--color-text-primary)]">
                {t.proGate.highlightFile}
              </span>
            </div>
          </div>

          {/* CTA */}
          <div className="space-y-2">
            <button
              onClick={() => openCheckoutModal('PRO')}
              className="astryx-btn-primary w-full h-11 px-6 text-sm"
            >
              <Zap className="w-4 h-4" />
              <span>{t.proGate.upgradeBtn}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={closeProGateModal}
              className="astryx-btn-ghost w-full h-9 text-xs"
            >
              {t.proGate.cancelBtn}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

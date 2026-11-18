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
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-md cyber-card cyber-card-glow rounded-2xl p-6 sm:p-8 border border-amber-500/40 shadow-[0_0_35px_rgba(245,158,11,0.2)] space-y-6"
        >
          {/* Close Button */}
          <button
            onClick={closeProGateModal}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Header */}
          <div className="space-y-2 text-center sm:text-left">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.3)]">
              <Crown className="w-6 h-6" />
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-mono font-bold tracking-widest uppercase text-amber-400">
                {t.proGate.title}
              </span>
              <h3 className="text-xl font-bold font-mono text-white">
                {t.proGate.unlockModalTitle}
              </h3>
              <p className="text-xs text-zinc-400">
                {t.proGate.desc}
              </p>
            </div>
          </div>

          {/* Reason Box */}
          <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs font-mono text-amber-300 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{proGateReason || t.proGate.reasonPassword}</span>
          </div>

          {/* Feature Highlights */}
          <div className="p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 space-y-2 text-xs font-mono text-zinc-300">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{t.proGate.labelDestruction}</span>
              <span className="text-orange-400 font-bold">{t.proGate.highlightBurn}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{t.proGate.labelPassword}</span>
              <span className="text-amber-400 font-bold">{t.proGate.highlightPassword}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{t.proGate.labelTtl}</span>
              <span className="text-white font-bold">{t.proGate.highlightTtl}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{t.proGate.labelChars}</span>
              <span className="text-white font-bold">{t.proGate.highlightChars}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">{t.proGate.labelFile}</span>
              <span className="text-white font-bold">{t.proGate.highlightFile}</span>
            </div>
          </div>

          {/* CTA */}
          <div className="space-y-2">
            <button
              onClick={() => openCheckoutModal('PRO')}
              className="w-full py-3 px-6 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-mono text-xs font-bold transition-all shadow-[0_0_20px_rgba(245,158,11,0.4)] flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" />
              <span>{t.proGate.upgradeBtn}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={closeProGateModal}
              className="w-full py-2.5 text-xs font-mono text-zinc-400 hover:text-white transition-colors"
            >
              {t.proGate.cancelBtn}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

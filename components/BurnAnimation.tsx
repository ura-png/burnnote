'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Flame, PlusCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

interface BurnAnimationProps {
  onComplete?: () => void;
  message?: string;
  noteId?: string;
}

export default function BurnAnimation({ message }: BurnAnimationProps) {
  const { t } = useLanguage();
  const displayMsg = message || t.burnAnimation.destroyedDefaultDesc;

  return (
    <div className="relative flex flex-col items-center justify-center p-6 sm:p-12 text-center">
      {/* Crisp Architectural Seal */}
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="w-12 h-12 rounded-[6px] bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mb-5 text-[var(--color-error)]"
      >
        <Flame className="w-6 h-6" />
      </motion.div>

      {/* Title & Description */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06, duration: 0.2 }}
        className="space-y-2 max-w-md mb-7"
      >
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 astryx-badge-danger font-mono text-[11px] uppercase tracking-wider">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{t.burnAnimation.zeroTrace}</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
          {t.burnAnimation.destroyedTitle}
        </h1>

        <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
          {displayMsg}
        </p>
      </motion.div>

      {/* Forensic Purge Receipt */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.2 }}
        className="w-full max-w-md astryx-panel p-4 text-left font-mono text-xs space-y-2 mb-7"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-tertiary)]">
          <span className="font-sans font-semibold text-[var(--color-text-primary)]">
            {t.burnAnimation.auditLogTitle}
          </span>
          <span className="text-[var(--color-success-text)] font-semibold uppercase">
            {t.burnAnimation.zeroTrace}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">{t.burnAnimation.payloadLine}</span>
          <span className="text-[var(--color-error-text)] font-semibold">
            {t.burnAnimation.purgedFromDb}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">
            {t.burnAnimation.clientBufferLine}
          </span>
          <span className="text-[var(--color-success-text)] font-semibold">
            {t.burnAnimation.zeroizedInMemory}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">{t.burnAnimation.statusLine}</span>
          <span className="text-[var(--color-text-tertiary)]">
            {t.burnAnimation.status404}
          </span>
        </div>
      </motion.div>

      {/* Primary Action */}
      <Link href="/" className="astryx-btn-primary h-10 px-5 text-sm">
        <PlusCircle className="w-4 h-4" />
        <span>{t.burnAnimation.createAnotherBtn}</span>
        <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

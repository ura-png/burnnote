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

// Subtle warm ash & ember specks — calm Astryx editorial motion (zero neon)
const ASH_PARTICLES = [
  { id: 1, x: -110, y: 70, size: 4, delay: 0.0, duration: 3.2, tone: 'ember' },
  { id: 2, x: -75, y: 100, size: 3, delay: 0.4, duration: 3.6, tone: 'ash' },
  { id: 3, x: -35, y: 90, size: 4, delay: 0.2, duration: 2.9, tone: 'ash' },
  { id: 4, x: 15, y: 110, size: 3, delay: 0.6, duration: 3.5, tone: 'ember' },
  { id: 5, x: 55, y: 85, size: 3.5, delay: 0.15, duration: 3.1, tone: 'ash' },
  { id: 6, x: 95, y: 105, size: 4, delay: 0.5, duration: 3.4, tone: 'ember' },
  { id: 7, x: -55, y: 65, size: 2.5, delay: 0.9, duration: 3.8, tone: 'ash' },
  { id: 8, x: 70, y: 70, size: 2.5, delay: 0.75, duration: 3.7, tone: 'ash' },
];

export default function BurnAnimation({ message, noteId }: BurnAnimationProps) {
  const { t } = useLanguage();
  const displayMsg = message || t.burnAnimation.destroyedDefaultDesc;

  return (
    <div className="relative flex flex-col items-center justify-center p-8 sm:p-14 text-center overflow-hidden">
      {/* Subtle Rising Ash Particles */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        {ASH_PARTICLES.map((p) => (
          <motion.span
            key={p.id}
            initial={{ x: p.x, y: p.y, opacity: 0, scale: 0.5 }}
            animate={{
              x: [p.x, p.x + (p.id % 2 === 0 ? 14 : -14), p.x + (p.id % 2 === 0 ? -6 : 10)],
              y: [p.y, p.y - 95, p.y - 180],
              opacity: [0, 0.55, 0],
              scale: [0.6, 1, 0.3],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeOut',
            }}
            style={{
              width: p.size,
              height: p.size,
              backgroundColor: p.tone === 'ember' ? 'var(--color-error)' : 'var(--color-text-tertiary)',
            }}
            className="absolute rounded-full"
          />
        ))}
      </div>

      {/* Central Emblem */}
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="w-14 h-14 rounded-2xl bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mb-6 text-[var(--color-error)] relative z-10"
      >
        <Flame className="w-7 h-7" />
      </motion.div>

      {/* Title & Description */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.3 }}
        className="space-y-2.5 max-w-lg mb-7 relative z-10"
      >
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full astryx-badge-danger text-xs font-medium">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{t.burnAnimation.zeroTrace}</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
          {t.burnAnimation.destroyedTitle}
        </h1>

        <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
          {displayMsg}
        </p>
      </motion.div>

      {/* Forensic Purge Receipt */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18, duration: 0.3 }}
        className="w-full max-w-md astryx-panel p-4 text-left font-mono text-xs space-y-2 mb-8 relative z-10"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-tertiary)]">
          <span className="font-sans font-semibold text-[var(--color-text-primary)]">
            {t.burnAnimation.auditLogTitle}
          </span>
          <span className="text-[var(--color-success-text)] font-semibold">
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
          <span className="text-[var(--color-text-secondary)]">sessionStorage &amp; #key</span>
          <span className="text-[var(--color-text-primary)] font-semibold">WIPED</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">{t.burnAnimation.statusLine}</span>
          <span className="text-[var(--color-text-tertiary)]">
            {noteId ? `note_${noteId.slice(0, 6)}… → ` : ''}
            {t.burnAnimation.status404}
          </span>
        </div>
      </motion.div>

      {/* Primary Action */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.24, duration: 0.3 }}
        className="relative z-10"
      >
        <Link href="/" className="astryx-btn-primary h-11 px-6 text-sm">
          <PlusCircle className="w-4 h-4" />
          <span>{t.burnAnimation.createAnotherBtn}</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </motion.div>
    </div>
  );
}

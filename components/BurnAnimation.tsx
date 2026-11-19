'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Flame, Terminal, PlusCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

interface BurnAnimationProps {
  onComplete?: () => void;
  message?: string;
  noteId?: string;
}

// Deterministic ash/ember particles for hydration-safe framer-motion rendering
const ASH_PARTICLES = [
  { id: 1, x: -120, y: 80, size: 4, delay: 0.0, duration: 2.8, color: '#FF2E54' },
  { id: 2, x: -85, y: 110, size: 3, delay: 0.3, duration: 3.1, color: '#FF2E54' },
  { id: 3, x: -45, y: 95, size: 5, delay: 0.15, duration: 2.5, color: '#00FF87' },
  { id: 4, x: -15, y: 120, size: 3, delay: 0.5, duration: 3.4, color: '#a1a1aa' },
  { id: 5, x: 20, y: 105, size: 4, delay: 0.2, duration: 2.9, color: '#FF2E54' },
  { id: 6, x: 55, y: 90, size: 3, delay: 0.65, duration: 3.2, color: '#00F0FF' },
  { id: 7, x: 95, y: 115, size: 5, delay: 0.1, duration: 2.6, color: '#FF2E54' },
  { id: 8, x: 130, y: 85, size: 3, delay: 0.45, duration: 3.0, color: '#71717a' },
  { id: 9, x: -65, y: 70, size: 2.5, delay: 0.8, duration: 3.5, color: '#a1a1aa' },
  { id: 10, x: 75, y: 75, size: 2.5, delay: 0.9, duration: 3.3, color: '#FF2E54' },
  { id: 11, x: 0, y: 130, size: 4, delay: 0.35, duration: 2.7, color: '#00FF87' },
  { id: 12, x: -105, y: 100, size: 3, delay: 0.7, duration: 3.1, color: '#71717a' },
];

export default function BurnAnimation({ message, noteId }: BurnAnimationProps) {
  const { t } = useLanguage();
  const displayMsg = message || t.burnAnimation.destroyedDefaultDesc;

  return (
    <div className="relative flex flex-col items-center justify-center p-8 sm:p-14 text-center overflow-hidden">
      {/* Floating Ash & Ember Particles */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        {ASH_PARTICLES.map((p) => (
          <motion.span
            key={p.id}
            initial={{ x: p.x, y: p.y, opacity: 0, scale: 0.4 }}
            animate={{
              x: [p.x, p.x + (p.id % 2 === 0 ? 18 : -18), p.x + (p.id % 2 === 0 ? -8 : 12)],
              y: [p.y, p.y - 110, p.y - 210],
              opacity: [0, 0.9, 0],
              scale: [0.5, 1.15, 0.2],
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
              backgroundColor: p.color,
              boxShadow: `0 0 10px ${p.color}`,
            }}
            className="absolute rounded-full"
          />
        ))}
      </div>

      {/* Central Burn/Purge Emblem */}
      <motion.div
        initial={{ scale: 0.75, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="w-18 h-18 p-4 rounded-2xl bg-[#090A0F] border border-[#FF2E54]/40 flex items-center justify-center mb-6 shadow-[0_0_35px_rgba(255,46,84,0.25)] relative"
      >
        <div className="absolute inset-0 rounded-2xl bg-[#FF2E54]/15 blur-xl animate-pulse" />
        <Flame className="w-9 h-9 text-[#FF2E54] relative z-10" />
      </motion.div>

      {/* Primary Purged Title */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4 }}
        className="space-y-2 max-w-lg mb-6 relative z-10"
      >
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF2E54]/10 border border-[#FF2E54]/30 text-[#FF2E54] font-mono text-[11px] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>ZERO-TRACE OBLITERATION COMPLETE</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold font-sans tracking-tight text-white">
          Data Purged.{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF2E54] to-rose-300">
            Секрет повністю видалено.
          </span>
        </h1>

        <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
          {displayMsg}
        </p>
      </motion.div>

      {/* Forensic Terminal Diagnostics Box */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.4 }}
        className="w-full max-w-md rounded-xl bg-[#090A0F]/95 border border-white/10 p-4 text-left font-mono text-[11px] space-y-1.5 mb-8 text-zinc-400 shadow-inner relative z-10"
      >
        <div className="flex items-center justify-between pb-2 mb-1 border-b border-white/10 text-zinc-500 text-[10px]">
          <span className="flex items-center gap-1.5 text-zinc-300">
            <Terminal className="w-3 h-3 text-[#00FF87]" />
            {t.burnAnimation.auditLogTitle}
          </span>
          <span className="text-[#00FF87] font-semibold">{t.burnAnimation.zeroTrace}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.payloadLine} </span>
          <span className="text-[#FF2E54] font-semibold">{t.burnAnimation.purgedFromDb}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.clientBufferLine} </span>
          <span className="text-[#00FF87] font-semibold">{t.burnAnimation.zeroizedInMemory}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>sessionStorage &amp; URL #key: </span>
          <span className="text-[#00F0FF] font-semibold">WIPED</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.statusLine} </span>
          <span className="text-zinc-400">
            {noteId ? `note_${noteId.slice(0, 6)}... → ` : ''}
            {t.burnAnimation.status404}
          </span>
        </div>
      </motion.div>

      {/* Action to create another note */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35, duration: 0.4 }}
        className="relative z-10"
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl astrix-btn-primary font-mono text-xs transition-all active:scale-95"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{t.burnAnimation.createAnotherBtn}</span>
          <ArrowRight className="w-4 h-4 ml-0.5" />
        </Link>
      </motion.div>
    </div>
  );
}

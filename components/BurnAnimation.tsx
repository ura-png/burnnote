'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, ShieldCheck, Terminal, PlusCircle, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

interface BurnAnimationProps {
  onComplete?: () => void;
  message?: string;
  noteId?: string;
}

export default function BurnAnimation({ message, noteId }: BurnAnimationProps) {
  const { t } = useLanguage();
  const displayMsg = message || t.burnAnimation.destroyedDefaultDesc;

  return (
    <div className="relative flex flex-col items-center justify-center p-8 sm:p-14 text-center overflow-hidden">
      {/* Central Terminal / Status Badge */}
      <motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-6 shadow-xl relative"
      >
        <div className="absolute inset-0 rounded-2xl bg-emerald-500/10 blur-xl" />
        <CheckCircle2 className="w-8 h-8 text-emerald-400 relative z-10 stroke-[2.2]" />
      </motion.div>

      {/* Terminal Diagnostics Box */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15, duration: 0.4 }}
        className="w-full max-w-md rounded-xl bg-zinc-950 border border-zinc-800/80 p-4 text-left font-mono text-[11px] space-y-1.5 mb-6 text-zinc-400 shadow-inner"
      >
        <div className="flex items-center justify-between pb-2 mb-1 border-b border-zinc-900 text-zinc-500 text-[10px]">
          <span className="flex items-center gap-1.5 text-zinc-400">
            <Terminal className="w-3 h-3 text-emerald-400" />
            {t.burnAnimation.auditLogTitle}
          </span>
          <span className="text-emerald-400 font-semibold">{t.burnAnimation.zeroTrace}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.payloadLine} </span>
          <span className="text-red-400">{t.burnAnimation.purgedFromDb}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.clientBufferLine} </span>
          <span className="text-emerald-400">{t.burnAnimation.zeroizedInMemory}</span>
        </div>

        <div className="text-zinc-300">
          <span className="text-zinc-600">&gt; </span>
          <span>{t.burnAnimation.statusLine} </span>
          <span className="text-zinc-400">{t.burnAnimation.status404}</span>
        </div>
      </motion.div>

      {/* Status Headings */}
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.4 }}
        className="space-y-2 max-w-md mb-8"
      >
        <h2 className="text-xl sm:text-2xl font-bold font-mono tracking-tight text-white">
          {t.burnAnimation.destroyedTitle}
        </h2>

        <p className="text-xs text-zinc-400 font-sans leading-relaxed">
          {displayMsg}
        </p>
      </motion.div>

      {/* Action to create another note */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35, duration: 0.4 }}
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-all shadow-md active:scale-95"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>{t.burnAnimation.createAnotherBtn}</span>
          <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
        </Link>
      </motion.div>
    </div>
  );
}

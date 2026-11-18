'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldCheck, Key, Lock, Database, ArrowRight, Flame, ServerOff, Terminal } from 'lucide-react';
import { useModals } from '@/context/ModalContext';
import { useLanguage } from '@/context/LanguageContext';

export default function SecurityArchitectureModal() {
  const { isSecurityArchOpen, closeSecurityArch } = useModals();
  const { t } = useLanguage();

  useEffect(() => {
    if (!isSecurityArchOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSecurityArch();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSecurityArchOpen, closeSecurityArch]);

  if (!isSecurityArchOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.15 }}
          className="relative w-full max-w-3xl rounded-2xl border border-zinc-800 bg-[#09090b]/98 p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl max-h-[85vh] overflow-y-auto space-y-6"
        >
          {/* Close Button */}
          <button
            onClick={closeSecurityArch}
            className="absolute top-5 right-5 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 text-xs font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{t.securityArch.badge}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold font-mono text-white tracking-tight">
              {t.securityArch.title}
            </h2>
            <p className="text-xs text-zinc-400 font-sans">
              {t.securityArch.subtitle}
            </p>
          </div>

          {/* Interactive Pipeline Diagram */}
          <div className="p-4 sm:p-5 rounded-xl bg-zinc-900/60 border border-zinc-800/80 space-y-4">
            <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              <span>End-to-End Cryptographic Flow</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs font-mono">
              <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/90 space-y-1.5">
                <div className="flex items-center justify-between text-emerald-400">
                  <Key className="w-4 h-4" />
                  <span className="text-[10px] text-zinc-500">Step 1</span>
                </div>
                <div className="font-semibold text-zinc-200">Local Browser</div>
                <div className="text-[11px] text-zinc-400 font-sans">
                  Generate 256-bit key via native <code className="text-zinc-300">crypto.subtle</code>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/90 space-y-1.5">
                <div className="flex items-center justify-between text-cyan-400">
                  <Lock className="w-4 h-4" />
                  <span className="text-[10px] text-zinc-500">Step 2</span>
                </div>
                <div className="font-semibold text-zinc-200">AES-256-GCM</div>
                <div className="text-[11px] text-zinc-400 font-sans">
                  Encrypt payload locally. Key placed into URL fragment <code className="text-zinc-300">#key=...</code>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/90 space-y-1.5">
                <div className="flex items-center justify-between text-amber-400">
                  <Database className="w-4 h-4" />
                  <span className="text-[10px] text-zinc-500">Step 3</span>
                </div>
                <div className="font-semibold text-zinc-200">Blind Storage</div>
                <div className="text-[11px] text-zinc-400 font-sans">
                  Supabase stores ONLY ciphertext. Server cannot read the note
                </div>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-800/90 space-y-1.5">
                <div className="flex items-center justify-between text-orange-400">
                  <Flame className="w-4 h-4" />
                  <span className="text-[10px] text-zinc-500">Step 4</span>
                </div>
                <div className="font-semibold text-zinc-200">Instant Obliteration</div>
                <div className="text-[11px] text-zinc-400 font-sans">
                  Recipient consumes ciphertext, DB wipes row, decrypted in RAM
                </div>
              </div>
            </div>
          </div>

          {/* 4 Detailed Flow Steps */}
          <div className="space-y-3.5 text-xs font-mono">
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80 space-y-1">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center text-[10px] font-bold">1</span>
                {t.securityArch.step1Title}
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-7">
                {t.securityArch.step1Desc}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80 space-y-1">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-cyan-500/10 text-cyan-400 flex items-center justify-center text-[10px] font-bold">2</span>
                {t.securityArch.step2Title}
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-7">
                {t.securityArch.step2Desc}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80 space-y-1">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-indigo-500/10 text-indigo-400 flex items-center justify-center text-[10px] font-bold">3</span>
                {t.securityArch.step3Title}
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-7">
                {t.securityArch.step3Desc}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80 space-y-1">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-orange-500/10 text-orange-400 flex items-center justify-center text-[10px] font-bold">4</span>
                {t.securityArch.step4Title}
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-7">
                {t.securityArch.step4Desc}
              </p>
            </div>
          </div>

          {/* Technical FAQ Callout */}
          <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800/80 text-xs font-mono space-y-2">
            <div className="font-semibold text-zinc-200 flex items-center gap-2">
              <ServerOff className="w-4 h-4 text-emerald-400" />
              <span>Why URL Hash Fragments (#key=...) Are Strictly Zero-Knowledge</span>
            </div>
            <p className="text-zinc-400 font-sans leading-relaxed">
              Per RFC 3986 (URI Generic Syntax), the fragment identifier (everything after <code className="text-zinc-300">#</code>) is processed exclusively by the user agent (browser) and is never transmitted in HTTP request headers or bodies. Neither our Next.js edge servers nor Cloudflare nor upstream ISPs can ever observe your encryption key.
            </p>
          </div>

          {/* Action button */}
          <div className="pt-2 flex justify-end">
            <button
              onClick={closeSecurityArch}
              className="px-5 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-all active:scale-95"
            >
              Close Architecture
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

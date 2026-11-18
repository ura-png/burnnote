'use client';

import React from 'react';
import Link from 'next/link';
import { Flame, ShieldCheck, EyeOff, Lock, Terminal, Sparkles } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useModals } from '@/context/ModalContext';

export default function Footer() {
  const { t } = useLanguage();
  const { openSecurityArch, openTerms, openCommandPalette } = useModals();

  return (
    <footer className="border-t border-zinc-800/80 bg-[#060609]/90 backdrop-blur-xl py-8 sm:py-10 text-xs font-mono text-zinc-400 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top Section */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-zinc-800/60">
          {/* Brand & Badges */}
          <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 text-center sm:text-left">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="w-6 h-6 rounded-md bg-zinc-900 border border-zinc-800 flex items-center justify-center group-hover:border-zinc-700 transition-colors">
                <Flame className="w-3.5 h-3.5 text-orange-400" />
              </div>
              <span className="font-bold text-white tracking-wider text-sm">
                BURNNOTE
              </span>
            </Link>

            <span className="hidden sm:inline text-zinc-700">•</span>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-950/40 border border-emerald-500/20 text-emerald-400">
                <ShieldCheck className="w-3 h-3" />
                {t.footer.architectureBadge}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300">
                <EyeOff className="w-3 h-3 text-zinc-400" />
                {t.footer.noLogs}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-950/40 border border-cyan-500/20 text-cyan-400">
                <Lock className="w-3 h-3" />
                {t.footer.e2e}
              </span>
            </div>
          </div>

          {/* Quick Hotkey Hint */}
          <button
            onClick={openCommandPalette}
            type="button"
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900/80 hover:bg-zinc-800/90 border border-zinc-800 text-zinc-300 transition-all text-[11px] group"
          >
            <Terminal className="w-3.5 h-3.5 text-zinc-400 group-hover:text-emerald-400 transition-colors" />
            <span>Command Palette</span>
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-700 text-[10px] text-zinc-400 font-sans">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* Bottom Section */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-zinc-500 text-[11px]">
          <div>
            <span>{t.footer.rights}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 sm:gap-6">
            <button
              type="button"
              onClick={openSecurityArch}
              className="hover:text-zinc-300 transition-colors underline-offset-4 hover:underline"
            >
              {t.footer.howItWorksLink}
            </button>
            <button
              type="button"
              onClick={openTerms}
              className="hover:text-zinc-300 transition-colors underline-offset-4 hover:underline"
            >
              {t.footer.termsLink}
            </button>
            <Link
              href="/pricing"
              className="hover:text-zinc-300 transition-colors underline-offset-4 hover:underline"
            >
              {t.footer.pricingLink}
            </Link>
            <Link
              href="/admin"
              className="hover:text-amber-400 transition-colors text-zinc-600 hover:underline"
            >
              Telemetry HUD
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

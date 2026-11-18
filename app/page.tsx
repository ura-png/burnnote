'use client';

import React, { useEffect } from 'react';
import CreateNoteForm from '@/components/CreateNoteForm';
import { 
  ShieldCheck, 
  Flame, 
  Zap, 
  EyeOff, 
  Cpu, 
  KeyRound, 
  Terminal, 
  ArrowRight 
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';

export default function HomePage() {
  const { t } = useLanguage();
  const { openTermsGate } = useModals();

  // Legal & Security Disclaimer Gate: Check on first visit to home page
  useEffect(() => {
    try {
      const accepted = localStorage.getItem(TERMS_STORAGE_KEY);
      if (accepted !== 'true') {
        openTermsGate();
      }
    } catch {}
  }, [openTermsGate]);

  return (
    <div className="space-y-12 sm:space-y-16">
      {/* Hero Intro - Linear / Vercel Developer Aesthetic */}
      <section className="text-center space-y-4 max-w-3xl mx-auto pt-2 sm:pt-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-zinc-300 font-mono text-xs">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>{t.home.badge}</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight font-sans">
          {t.home.titleMain}{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-100 via-zinc-300 to-zinc-500">
            {t.home.titleHighlight}
          </span>
        </h1>

        <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed font-sans">
          {t.home.subtitle}
        </p>
      </section>

      {/* Main Interactive Form */}
      <section>
        <CreateNoteForm />
      </section>

      {/* Security Pillars / Enterprise Architecture Grid */}
      <section className="max-w-5xl mx-auto pt-8 border-t border-zinc-800/80 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-lg sm:text-xl font-bold font-mono text-white flex items-center justify-center gap-2">
            <Terminal className="w-4 h-4 text-indigo-400" />
            <span>{t.home.archTitle}</span>
          </h2>
          <p className="text-xs text-zinc-400 font-mono">
            {t.home.archSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1 */}
          <div className="linear-card p-5 rounded-2xl border border-zinc-800/80 hover:border-zinc-700/80 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-indigo-400">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card1Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card1Desc}
            </p>
          </div>

          {/* Card 2 */}
          <div className="linear-card p-5 rounded-2xl border border-zinc-800/80 hover:border-zinc-700/80 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400">
              <EyeOff className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card2Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card2Desc}
            </p>
          </div>

          {/* Card 3 */}
          <div className="linear-card p-5 rounded-2xl border border-zinc-800/80 hover:border-zinc-700/80 transition-colors space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-amber-400">
              <Zap className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card3Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card3Desc}
            </p>
          </div>
        </div>

        {/* Zero Footprint Enterprise Assurance Banner */}
        <div className="p-5 rounded-2xl linear-card border border-zinc-800/80 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold font-mono text-white">
                {t.home.privacyBannerTitle}
              </h4>
              <p className="text-xs text-zinc-400 font-sans">
                {t.home.privacyBannerDesc}
              </p>
            </div>
          </div>

          <div className="shrink-0 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-400">
            {t.home.militaryStandard}
          </div>
        </div>
      </section>
    </div>
  );
}

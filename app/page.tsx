'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import CreateNoteForm from '@/components/CreateNoteForm';
import {
  ShieldCheck,
  Zap,
  EyeOff,
  KeyRound,
  Terminal,
  Activity,
  Crown,
  ArrowUpRight,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';

export default function HomePage() {
  const { t } = useLanguage();
  const { user, isPro, isEnterprise } = useAuth();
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

  const currentPlan = isEnterprise ? 'ENTERPRISE' : isPro ? 'PRO' : 'FREE';

  return (
    <div className="space-y-10 sm:space-y-14">
      {/* Astrix System Status Bar + Tier Selector Strip */}
      <section className="max-w-4xl mx-auto">
        <div className="astrix-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
          {/* System Status */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#00FF87]/10 border border-[#00FF87]/30 text-[#00FF87]">
              <span className="w-2 h-2 rounded-full bg-[#00FF87] animate-pulse shadow-[0_0_8px_#00FF87]" />
              <span className="font-semibold tracking-wider text-[11px]">SYSTEM OPERATIONAL</span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-zinc-400 text-[11px]">
              <Activity className="w-3.5 h-3.5 text-[#00F0FF]" />
              AES-256-GCM v3 • PBKDF2-600k • ZERO-LOG
            </span>
          </div>

          {/* Tier Selector Pills */}
          <div className="flex items-center gap-1.5">
            {(['FREE', 'PRO', 'ENTERPRISE'] as const).map((tier) => {
              const isActive = currentPlan === tier;
              return (
                <Link
                  key={tier}
                  href="/pricing"
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    isActive
                      ? tier === 'ENTERPRISE'
                        ? 'bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/40 shadow-[0_0_12px_rgba(0,240,255,0.2)]'
                        : tier === 'PRO'
                        ? 'bg-[#00FF87]/15 text-[#00FF87] border border-[#00FF87]/40 shadow-[0_0_12px_rgba(0,255,135,0.2)]'
                        : 'bg-white/10 text-white border border-white/20'
                      : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {tier !== 'FREE' && <Crown className="w-3 h-3" />}
                  <span>{tier}</span>
                  {!isActive && <ArrowUpRight className="w-2.5 h-2.5 opacity-60" />}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Hero Intro - Astrix Cyber-Security Aesthetic */}
      <section className="text-center space-y-4 max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0D0E15]/90 border border-white/10 text-[#00F0FF] font-mono text-xs backdrop-blur-md">
          <span className="w-1.5 h-1.5 rounded-full bg-[#00FF87] animate-pulse" />
          <span>{t.home.badge}</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight font-sans">
          {t.home.titleMain}{' '}
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#00FF87] via-[#00F0FF] to-white">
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

      {/* Security Pillars / Astrix Architecture Grid */}
      <section className="max-w-5xl mx-auto pt-8 border-t border-white/10 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-lg sm:text-xl font-bold font-mono text-white flex items-center justify-center gap-2">
            <Terminal className="w-4 h-4 text-[#00F0FF]" />
            <span>{t.home.archTitle}</span>
          </h2>
          <p className="text-xs text-zinc-400 font-mono">
            {t.home.archSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1 */}
          <div className="astrix-card p-5 rounded-2xl space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00F0FF]/10 border border-[#00F0FF]/25 flex items-center justify-center text-[#00F0FF]">
              <KeyRound className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card1Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card1Desc}
            </p>
          </div>

          {/* Card 2 */}
          <div className="astrix-card p-5 rounded-2xl space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#00FF87]/10 border border-[#00FF87]/25 flex items-center justify-center text-[#00FF87]">
              <EyeOff className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card2Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card2Desc}
            </p>
          </div>

          {/* Card 3 */}
          <div className="astrix-card p-5 rounded-2xl space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FF2E54]/10 border border-[#FF2E54]/25 flex items-center justify-center text-[#FF2E54]">
              <Zap className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold font-mono text-white">{t.home.card3Title}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">
              {t.home.card3Desc}
            </p>
          </div>
        </div>

        {/* Zero Footprint Enterprise Assurance Banner */}
        <div className="p-5 rounded-2xl astrix-card cyber-card-glow flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#00FF87]/10 border border-[#00FF87]/30 flex items-center justify-center text-[#00FF87] shrink-0">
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

          <div className="shrink-0 px-3 py-1 rounded-full bg-[#090A0F] border border-[#00F0FF]/30 text-[11px] font-mono text-[#00F0FF]">
            {t.home.militaryStandard}
          </div>
        </div>
      </section>
    </div>
  );
}

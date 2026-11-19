'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { 
  Check, 
  Flame, 
  Crown, 
  ShieldCheck, 
  Zap, 
  Lock, 
  Clock, 
  Paperclip, 
  HelpCircle,
  Server,
  ArrowRight,
  Users,
  Building2,
  Sparkles
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { BillingCycle, PLAN_LIMITS } from '@/lib/auth-and-subscription';

export default function PricingPage() {
  const { user, isPro, openCheckoutModal, openAuthModal } = useAuth();
  const { t } = useLanguage();
  const [cycle, setCycle] = useState<BillingCycle>('MONTHLY');

  const handleSelectPro = () => {
    if (!user) {
      openAuthModal('register');
    } else {
      openCheckoutModal('PRO');
    }
  };

  const handleSelectEnterprise = () => {
    if (!user) {
      openAuthModal('register');
    } else {
      openCheckoutModal('ENTERPRISE');
    }
  };

  return (
    <div className="space-y-12 max-w-6xl mx-auto py-4 sm:py-8 font-sans">
      {/* Title & Cycle Switcher - Astrix Cyber-Security Aesthetic */}
      <div className="text-center space-y-4 max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0D0E15] border border-[#00FF87]/30 text-[#00FF87] font-mono text-xs">
          <ShieldCheck className="w-3.5 h-3.5 text-[#00FF87]" />
          <span>{t.pricing.devPlansBadge}</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white font-sans">
          {t.pricing.mainHeading}
        </h1>

        <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl mx-auto font-sans">
          {t.pricing.subtitle}
        </p>

        {/* Billing Switcher Toggle */}
        <div className="pt-2 flex items-center justify-center">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#0D0E15] border border-white/10 text-xs font-mono">
            <button
              onClick={() => setCycle('MONTHLY')}
              className={`px-4 py-1.5 rounded-lg font-medium transition-all ${
                cycle === 'MONTHLY'
                  ? 'bg-white/10 text-white shadow-sm border border-white/15'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.pricing.cycleMonthly}
            </button>

            <button
              onClick={() => setCycle('YEARLY')}
              className={`px-4 py-1.5 rounded-lg font-medium transition-all flex items-center gap-2 ${
                cycle === 'YEARLY'
                  ? 'bg-[#00FF87]/15 text-[#00FF87] shadow-sm border border-[#00FF87]/35'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>{t.pricing.cycleYearly}</span>
              <span className="px-1.5 py-0.2 rounded bg-[#00FF87]/20 text-[#00FF87] text-[10px] font-bold">
                -20%
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Pricing Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {/* 1. FREE PLAN */}
        <div className="linear-card rounded-2xl p-6 sm:p-8 border border-zinc-800/80 bg-[#0f0f12] flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                {t.pricing.freeTitle}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl sm:text-4xl font-bold font-mono text-white">{t.pricing.freePrice}</span>
                <span className="text-xs font-mono text-zinc-400">/{t.pricing.freePeriod}</span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                {t.pricing.freeDesc}
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-800/80 space-y-2.5 font-mono text-xs">
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featCharLimitFree}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featFileFree}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featTtlFree}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featViewsFree}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-300">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featPassFree}</span>
              </div>
            </div>
          </div>

          <Link
            href="/"
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-mono text-xs font-medium text-center transition-colors block active:scale-95"
          >
            {user && !isPro ? t.pricing.freeBtnCurrent : t.pricing.freeBtnUse}
          </Link>
        </div>

        {/* 2. PRO PLAN (FEATURED - Linear Style) */}
        <div className="linear-card rounded-2xl p-6 sm:p-8 border border-zinc-700 bg-[#121216] shadow-xl flex flex-col justify-between space-y-6 relative">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-200 font-mono text-[10px] uppercase font-semibold">
            {t.pricing.proPopularBadge}
          </div>

          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-indigo-400 font-semibold flex items-center gap-1.5">
                <Crown className="w-3.5 h-3.5 text-indigo-400" />
                {t.pricing.proTitle}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl sm:text-4xl font-bold font-mono text-white">
                  {cycle === 'YEARLY' ? t.pricing.proPriceYearly : t.pricing.proPriceMonthly}
                </span>
                <span className="text-xs font-mono text-zinc-400">
                  {cycle === 'YEARLY' ? t.pricing.proPeriodYear : t.pricing.proPeriodMonth}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                {t.pricing.proDesc}
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-800/80 space-y-2.5 font-mono text-xs">
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featCharLimitPro}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featFilePro}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featTtlPro}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featPassPro}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featScreenTimerPro}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.pricing.featPriorityPro}</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleSelectPro}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold text-center transition-all shadow-md flex items-center justify-center gap-2 active:scale-95"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{isPro ? t.pricing.manageSubBtn : t.pricing.proBtn}</span>
          </button>
        </div>

        {/* 3. ENTERPRISE PLAN */}
        <div className="linear-card rounded-2xl p-6 sm:p-8 border border-zinc-800/90 bg-[#0d0d10] hover:border-zinc-700 transition-colors flex flex-col justify-between space-y-6 relative">
          <div className="space-y-4">
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-purple-400 font-semibold flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-purple-400" />
                {t.pricing.entTitle}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl sm:text-4xl font-bold font-mono text-white">
                  {cycle === 'YEARLY' ? t.pricing.entPriceYearly : t.pricing.entPriceMonthly}
                </span>
                <span className="text-xs font-mono text-zinc-400">
                  {cycle === 'YEARLY' ? t.pricing.proPeriodYear : t.pricing.proPeriodMonth}
                </span>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed pt-1">
                {t.pricing.entDesc}
              </p>
            </div>

            <div className="pt-4 border-t border-zinc-800/80 space-y-2.5 font-mono text-xs">
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featCharLimitEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featFileEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featWorkspacesEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featAuditEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featRateLimitEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featBadgesEnt}</span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-200">
                <Check className="w-4 h-4 text-purple-400 shrink-0" />
                <span>{t.pricing.featApiEnt}</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleSelectEnterprise}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 font-mono text-xs font-semibold text-center transition-colors block active:scale-95 shadow-sm"
          >
            {t.pricing.entBtn}
          </button>
        </div>
      </div>

      {/* Zero-Knowledge Security Notice */}
      <div className="linear-card rounded-2xl p-6 border border-zinc-800/80 flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
        <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5 text-indigo-400" />
        </div>
        <div className="space-y-1 flex-1">
          <h4 className="text-sm font-bold font-mono text-white">
            {t.pricing.archGuaranteeTitle}
          </h4>
          <p className="text-xs text-zinc-400 leading-relaxed font-sans">
            {t.pricing.archGuaranteeDesc}
          </p>
        </div>
        <Link
          href="/"
          className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-all active:scale-95 shadow-md"
        >
          <Flame className="w-3.5 h-3.5" />
          <span>{t.pricing.createNoteBtn || 'Create Note'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* FAQ Section */}
      <div className="space-y-4 pt-6 border-t border-zinc-800/80">
        <h3 className="text-lg font-bold font-mono text-white flex items-center gap-2 justify-center">
          <HelpCircle className="w-4 h-4 text-zinc-400" />
          <span>{t.pricing.faqTitle}</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 rounded-xl linear-card border border-zinc-800/80 space-y-2">
            <h4 className="text-xs font-mono font-bold text-white">{t.pricing.q1}</h4>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">{t.pricing.a1}</p>
          </div>
          <div className="p-5 rounded-xl linear-card border border-zinc-800/80 space-y-2">
            <h4 className="text-xs font-mono font-bold text-white">{t.pricing.q2}</h4>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">{t.pricing.a2}</p>
          </div>
          <div className="p-5 rounded-xl linear-card border border-zinc-800/80 space-y-2">
            <h4 className="text-xs font-mono font-bold text-white">{t.pricing.q3}</h4>
            <p className="text-xs text-zinc-400 leading-relaxed font-sans">{t.pricing.a3}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

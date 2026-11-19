'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import CreateNoteForm from '@/components/CreateNoteForm';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';

export default function HomePage() {
  const { t } = useLanguage();
  const { isPro, isEnterprise } = useAuth();
  const { openTermsGate, openSecurityArch } = useModals();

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
    <div className="space-y-12 sm:space-y-16">
      {/* Editorial Header — Clean Typography, Zero Decorative Clutter */}
      <section className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div className="space-y-3 max-w-xl">
          <h1 className="text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.12]">
            {t.home.titleMain}{' '}
            <span className="text-[var(--color-text-secondary)]">
              {t.home.titleHighlight}
            </span>
          </h1>

          <p className="text-[15px] sm:text-base text-[var(--color-text-secondary)] leading-relaxed">
            {t.home.subtitle}
          </p>
        </div>

        {/* Quiet Tier Selector */}
        <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs self-start sm:self-end shrink-0">
          {(['FREE', 'PRO', 'ENTERPRISE'] as const).map((tier) => {
            const isActive = currentPlan === tier;
            const label =
              tier === 'FREE' ? 'Free' : tier === 'PRO' ? 'Pro' : 'Enterprise';
            return (
              <Link
                key={tier}
                href="/pricing"
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs transition-all ${
                  isActive
                    ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold shadow-sm'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] font-medium'
                }`}
              >
                <span>{label}</span>
                {!isActive && <ArrowUpRight className="w-2.5 h-2.5 opacity-50" />}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Main Secret Workbench */}
      <section>
        <CreateNoteForm />
      </section>

      {/* Minimal Editorial Specification Strip (No Icon-Box Cliché Cards) */}
      <section className="max-w-4xl mx-auto pt-8 border-t border-[var(--color-border)] space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-[-0.015em] text-[var(--color-text-primary)]">
            {t.home.archTitle}
          </h2>
          <button
            type="button"
            onClick={openSecurityArch}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors self-start sm:self-auto"
          >
            <span>{t.home.militaryStandard}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2">
            <span className="font-mono text-xs text-[var(--color-text-tertiary)]">01</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card1Title}
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card1Desc}
            </p>
          </div>

          <div className="space-y-2">
            <span className="font-mono text-xs text-[var(--color-text-tertiary)]">02</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card2Title}
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card2Desc}
            </p>
          </div>

          <div className="space-y-2">
            <span className="font-mono text-xs text-[var(--color-text-tertiary)]">03</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card3Title}
            </h3>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card3Desc}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

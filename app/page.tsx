'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import CreateNoteForm from '@/components/CreateNoteForm';
import HomeTrustSection from '@/components/HomeTrustSection';
import { ArrowUpRight } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';
import { assertNativeCryptoSurfaceSync } from '@/lib/security-and-crypto';

export default function HomePage() {
  const { t, lang } = useLanguage();
  const { isPro, isEnterprise } = useAuth();
  const { openSecurityArch } = useModals();
  const [cryptoReady, setCryptoReady] = useState<boolean>(true);

  useEffect(() => {
    try {
      const check = assertNativeCryptoSurfaceSync();
      setCryptoReady(check.intact);
    } catch {
      setCryptoReady(false);
    }
  }, []);

  const currentPlan = isEnterprise ? 'ENTERPRISE' : isPro ? 'PRO' : 'FREE';
  const verifyLinkLabel =
    lang === 'uk'
      ? 'Перевірити самостійно'
      : lang === 'pl'
      ? 'Zweryfikuj na żywo'
      : lang === 'de'
      ? 'Live prüfen'
      : 'Verify live';

  return (
    <div className="space-y-10 sm:space-y-14 max-w-4xl mx-auto">
      {/* Official Meta Astryx Neutral Editorial Header — Zero Pill Clutter */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tracking-[0.08em] uppercase text-[var(--color-text-tertiary)]">
            <span className="inline-flex items-center gap-2">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  cryptoReady ? 'bg-[var(--color-success)]' : 'bg-[var(--color-warning)]'
                }`}
              />
              <span>AES-256-GCM · Zero-Knowledge</span>
            </span>
            <span className="text-[var(--color-border-emphasized)]">·</span>
            <Link
              href="/trust"
              className="inline-flex items-center gap-0.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)] transition-colors"
            >
              <span>{verifyLinkLabel}</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
          {currentPlan !== 'FREE' && (
            <Link
              href="/pricing"
              className="font-mono text-[11px] uppercase tracking-[0.06em] px-2 py-0.5 rounded-[var(--radius-inner)] astryx-badge-brand"
            >
              {currentPlan}
            </Link>
          )}
        </div>

        <h1 className="text-2xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15] max-w-2xl">
          {t.home.titleMain}{' '}
          <span className="text-[var(--color-text-secondary)] font-normal">
            {t.home.titleHighlight}
          </span>
        </h1>

        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-xl">
          {t.home.subtitle}
        </p>

        <p className="font-mono text-[11px] text-[var(--color-text-tertiary)] leading-relaxed">
          {lang === 'uk'
            ? 'Безкоштовно й без реєстрації · до 10 000 символів · файли до 5 МБ · захист паролем'
            : lang === 'pl'
            ? 'Za darmo, bez rejestracji · do 10 000 znaków · pliki do 5 MB · ochrona hasłem'
            : lang === 'de'
            ? 'Kostenlos, ohne Registrierung · bis 10.000 Zeichen · Dateien bis 5 MB · Passwortschutz'
            : 'Free, no signup · up to 10,000 chars · encrypted files up to 5 MB · password lock'}
        </p>
      </section>

      {/* Main Cryptographic Workbench */}
      <section>
        <CreateNoteForm />
      </section>

      {/* Architectural Specification Strip — Astryx Neutral Index */}
      <section className="pt-8 border-t border-[var(--color-border)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <h2 className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {t.home.archTitle}
          </h2>
          <button
            type="button"
            onClick={openSecurityArch}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)] transition-colors self-start sm:self-auto"
          >
            <span>{t.home.militaryStandard}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
          <div className="space-y-1.5 pt-3 border-t border-[var(--color-border)]">
            <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">01 /</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card1Title}
            </h3>
            <p className="text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card1Desc}
            </p>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-[var(--color-border)]">
            <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">02 /</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card2Title}
            </h3>
            <p className="text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card2Desc}
            </p>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-[var(--color-border)]">
            <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">03 /</span>
            <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {t.home.card3Title}
            </h3>
            <p className="text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
              {t.home.card3Desc}
            </p>
          </div>
        </div>
      </section>

      {/* Verifiable Zero-Knowledge Proof Strip & Direct FAQ */}
      <HomeTrustSection />
    </div>
  );
}

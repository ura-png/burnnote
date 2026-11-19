'use client';

import React from 'react';
import Link from 'next/link';
import { Flame, Command, Mail } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useModals } from '@/context/ModalContext';
import LanguageSwitcher from './LanguageSwitcher';

export const SUPPORT_EMAIL = 'burnnote.support@proton.me';

export default function Footer() {
  const { t, lang } = useLanguage();
  const { openSecurityArch, openTerms, openCommandPalette } = useModals();

  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-background-surface)] mt-auto transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-8 border-b border-[var(--color-border)]">
          {/* Brand & Protocol Summary */}
          <div className="space-y-2.5">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-7 h-7 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent)] flex items-center justify-center">
                <Flame className="w-3.5 h-3.5" />
              </div>
              <span className="font-semibold text-sm tracking-[-0.015em] text-[var(--color-text-primary)]">
                BurnNote
              </span>
            </Link>
            <p className="text-xs text-[var(--color-text-secondary)] flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>{t.footer.architectureBadge}</span>
              <span className="text-[var(--color-text-tertiary)]">·</span>
              <span>{t.footer.noLogs}</span>
              <span className="text-[var(--color-text-tertiary)]">·</span>
              <span>{t.footer.e2e}</span>
            </p>
            <div className="pt-0.5">
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                <span>
                  {lang === 'uk'
                    ? 'Підтримка та зв’язок:'
                    : lang === 'pl'
                    ? 'Kontakt i wsparcie:'
                    : lang === 'de'
                    ? 'Support & Kontakt:'
                    : 'Support & Contact:'}
                </span>
                <span className="font-mono font-medium text-[var(--color-text-primary)] underline underline-offset-4">
                  {SUPPORT_EMAIL}
                </span>
              </a>
            </div>
          </div>

          {/* Right Utilities */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="sm:hidden">
              <LanguageSwitcher />
            </div>
            <button
              onClick={openCommandPalette}
              type="button"
              className="astryx-btn-secondary h-9 px-3.5 text-xs"
            >
              <Command className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
              <span>{t.nav.commandPaletteBtn}</span>
              <kbd className="px-1.5 py-0.5 rounded-full bg-[var(--color-background-muted)] text-[10px] font-mono text-[var(--color-text-secondary)]">
                ⌘K
              </kbd>
            </button>
          </div>
        </div>

        {/* Bottom Legal & Navigation Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--color-text-tertiary)]">
          <span>{t.footer.rights}</span>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[var(--color-text-secondary)]">
            <button
              type="button"
              onClick={openSecurityArch}
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {t.footer.howItWorksLink}
            </button>
            <button
              type="button"
              onClick={openTerms}
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {t.footer.termsLink}
            </button>
            <Link
              href="/pricing"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {t.footer.pricingLink}
            </Link>
            <Link
              href="/request"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Запросити секрет'
                : lang === 'pl'
                ? 'Poproś o sekret'
                : lang === 'de'
                ? 'Geheimnis anfragen'
                : 'Request Secret'}
            </Link>
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Написати нам'
                : lang === 'pl'
                ? 'Kontakt'
                : lang === 'de'
                ? 'Kontakt'
                : 'Contact'}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

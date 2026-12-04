'use client';

import React from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useModals } from '@/context/ModalContext';
import LanguageSwitcher from './LanguageSwitcher';

export const SUPPORT_EMAIL = 'burnnote.support@proton.me';

export default function Footer() {
  const { t, lang } = useLanguage();
  const { openSecurityArch, openTerms } = useModals();

  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-background-surface)] mt-auto transition-colors">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-[var(--color-border)]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
              <Link href="/" className="font-semibold text-[var(--color-text-primary)] tracking-[-0.015em]">
                BurnNote
              </Link>
              <span className="text-[var(--color-text-tertiary)]">·</span>
              <span className="text-[var(--color-text-secondary)]">{t.footer.architectureBadge}</span>
              <span className="text-[var(--color-text-tertiary)]">·</span>
              <span className="text-[var(--color-text-secondary)]">{t.footer.noLogs}</span>
            </div>
            <div>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                <span className="font-mono text-[var(--color-text-primary)] underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)]">
                  {SUPPORT_EMAIL}
                </span>
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--color-text-secondary)]">
            <Link
              href="/trust"
              className="font-medium text-[var(--color-text-primary)] hover:underline underline-offset-4 transition-colors"
            >
              {lang === 'uk'
                ? 'Центр довіри та перевірка'
                : lang === 'pl'
                ? 'Centrum zaufania'
                : lang === 'de'
                ? 'Trust & Verifizierung'
                : 'Trust & Verification'}
            </Link>
            <Link
              href="/compare"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Порівняння'
                : lang === 'pl'
                ? 'Porównanie'
                : lang === 'de'
                ? 'Vergleich'
                : 'Compare'}
            </Link>
            <Link
              href="/guides"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Інструкції'
                : lang === 'pl'
                ? 'Poradniki'
                : lang === 'de'
                ? 'Anleitungen'
                : 'Guides'}
            </Link>
            <Link
              href="/tools/password-generator"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Генератор паролів'
                : lang === 'pl'
                ? 'Generator haseł'
                : lang === 'de'
                ? 'Passwort-Generator'
                : 'Password Generator'}
            </Link>
            <button
              type="button"
              onClick={openSecurityArch}
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {t.footer.howItWorksLink}
            </button>
            <Link
              href="/privacy"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Конфіденційність'
                : lang === 'pl'
                ? 'Prywatność'
                : lang === 'de'
                ? 'Datenschutz'
                : 'Privacy'}
            </Link>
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
            <Link
              href="/about"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              {lang === 'uk'
                ? 'Про проєкт'
                : lang === 'pl'
                ? 'O projekcie'
                : lang === 'de'
                ? 'Über uns'
                : 'About'}
            </Link>
            <a
              href="https://github.com/ura-png/burnnote"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--color-text-primary)] transition-colors font-medium text-[var(--color-text-primary)]"
            >
              GitHub
            </a>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] font-mono text-[var(--color-text-tertiary)]">
          <span>{t.footer.rights}</span>
          <div className="flex items-center gap-4">
            <div className="sm:hidden">
              <LanguageSwitcher />
            </div>
            <a
              href="/.well-known/security.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[var(--color-text-primary)] transition-colors"
            >
              security.txt
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

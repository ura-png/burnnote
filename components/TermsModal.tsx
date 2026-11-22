'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ShieldAlert,
  Lock,
  Flame,
  FileText,
  Scale,
  ArrowRight,
  ShieldCheck,
  Globe,
} from 'lucide-react';
import { useModals, TERMS_STORAGE_KEY } from '@/context/ModalContext';
import { useLanguage } from '@/context/LanguageContext';
import { Language } from '@/lib/i18n/translations';

const LANG_OPTIONS: { code: Language; label: string; flag: string }[] = [
  { code: 'en', label: 'EN', flag: '🇬🇧' },
  { code: 'uk', label: 'УКР', flag: '🇺🇦' },
  { code: 'pl', label: 'PL', flag: '🇵🇱' },
  { code: 'de', label: 'DE', flag: '🇩🇪' },
];

export default function TermsModal() {
  const { isTermsOpen, isTermsGate, closeTerms, acceptTermsGate } = useModals();
  const { t, lang, setLang } = useLanguage();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [hasAgreedCheck, setHasAgreedCheck] = useState(false);
  const [alreadyAcceptedOnDevice, setAlreadyAcceptedOnDevice] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(TERMS_STORAGE_KEY);
        setAlreadyAcceptedOnDevice(stored === 'true');
      } catch {}
    }
  }, [isTermsOpen]);

  useEffect(() => {
    if (!isTermsOpen || isTermsGate) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTerms();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTermsOpen, isTermsGate, closeTerms]);

  useEffect(() => {
    if (isTermsOpen) {
      setHasAgreedCheck(false);
    }
  }, [isTermsOpen]);

  if (!isTermsOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isTermsGate) {
      e.stopPropagation();
      return;
    }
    if (e.target === e.currentTarget) {
      closeTerms();
    }
  };

  const handleGateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAgreedCheck) return;
    acceptTermsGate();
  };

  return (
    <AnimatePresence>
      <div
        onClick={handleBackdropClick}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-2xl astryx-popover p-5 sm:p-8 max-h-[90dvh] overflow-y-auto overscroll-contain space-y-5 sm:space-y-6"
          role="dialog"
          aria-modal="true"
        >
          {/* Top Bar: Language Dropdown + Close */}
          <div className="flex items-center justify-between gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsLangOpen((v) => !v)}
                className="astryx-btn-secondary h-8 px-3 text-xs"
                aria-label="Select language"
              >
                <Globe className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                <span>{LANG_OPTIONS.find((l) => l.code === lang)?.label ?? 'EN'}</span>
                <span className="text-[var(--color-text-tertiary)]">▾</span>
              </button>
              <AnimatePresence>
                {isLangOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.1 }}
                    className="absolute top-full left-0 mt-1.5 w-32 astryx-popover overflow-hidden z-20 p-1"
                  >
                    {LANG_OPTIONS.map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          setLang(opt.code);
                          setIsLangOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] text-left text-xs transition-colors ${
                          lang === opt.code
                            ? 'bg-[var(--color-background-muted)] text-[var(--color-text-primary)] font-semibold'
                            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]'
                        }`}
                      >
                        <span>{opt.flag}</span>
                        <span>{opt.label}</span>
                        {lang === opt.code && (
                          <span className="ml-auto text-[var(--color-success)]">✓</span>
                        )}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {!isTermsGate && (
              <button
                onClick={closeTerms}
                type="button"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Header */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                  isTermsGate ? 'astryx-badge-warning' : 'astryx-badge'
                }`}
              >
                {isTermsGate ? (
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isTermsGate
                    ? t.terms.gateBadge || 'Mandatory Legal & Security Gate'
                    : t.terms.badge}
                </span>
              </div>

              {!isTermsGate && alreadyAcceptedOnDevice && (
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full astryx-badge-success text-xs font-medium">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{t.terms.acceptedBadge || 'Accepted on this device'}</span>
                </div>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {t.terms.title}
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {t.terms.subtitle}
            </p>
          </div>

          {/* Zero Liability Notice Banner */}
          <div className="p-4 rounded-[12px] astryx-badge-warning flex items-start gap-3 text-xs">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              {lang === 'uk' ? (
                <>
                  <strong className="font-semibold">Політика Zero-Knowledge:</strong> ключ
                  шифрування створюється лише у вашому браузері й ніколи не передається на сервер.
                  Сервіс працює за принципом «як є» та не має технічної можливості відновити
                  втрачені або вже знищені секрети.
                </>
              ) : lang === 'pl' ? (
                <>
                  <strong className="font-semibold">Polityka Zero-Knowledge:</strong> klucz
                  szyfrowania jest generowany wyłącznie w Twojej przeglądarce i nigdy nie trafia na
                  serwer. Usługa działa w modelu „as-is” bez możliwości odzyskania utraconych lub
                  zniszczonych danych.
                </>
              ) : lang === 'de' ? (
                <>
                  <strong className="font-semibold">Zero-Knowledge-Richtlinie:</strong> Der
                  Schlüssel wird ausschließlich in Ihrem Browser erzeugt und niemals an den Server
                  übertragen. Der Dienst wird „wie besehen“ bereitgestellt — verlorene oder
                  gelöschte Inhalte können nicht wiederhergestellt werden.
                </>
              ) : (
                <>
                  <strong className="font-semibold">Zero-Knowledge Policy:</strong> Encryption keys
                  are generated exclusively in your browser and never sent to our servers. BurnNote
                  is provided &quot;as-is&quot; with no technical ability to recover lost keys or
                  destroyed secrets.
                </>
              )}
            </div>
          </div>

          {/* 4 Pillars */}
          <div className="space-y-3 text-xs">
            <div className="astryx-panel p-4 space-y-1.5">
              <div className="font-semibold text-[var(--color-text-primary)] flex items-center gap-2 text-sm">
                <Scale className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
                <span>{t.terms.asIsTitle}</span>
              </div>
              <p className="text-[var(--color-text-secondary)] leading-relaxed pl-6">
                {t.terms.asIsDesc}
              </p>
            </div>

            <div className="astryx-panel p-4 space-y-1.5">
              <div className="font-semibold text-[var(--color-text-primary)] flex items-center gap-2 text-sm">
                <Lock className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
                <span>{t.terms.zkTitle}</span>
              </div>
              <p className="text-[var(--color-text-secondary)] leading-relaxed pl-6">
                {t.terms.zkDesc}
              </p>
            </div>

            <div className="astryx-panel p-4 space-y-1.5">
              <div className="font-semibold text-[var(--color-text-primary)] flex items-center gap-2 text-sm">
                <ShieldAlert className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
                <span>{t.terms.liabilityTitle}</span>
              </div>
              <p className="text-[var(--color-text-secondary)] leading-relaxed pl-6">
                {t.terms.liabilityDesc}
              </p>
            </div>

            <div className="astryx-panel p-4 space-y-1.5">
              <div className="font-semibold text-[var(--color-text-primary)] flex items-center gap-2 text-sm">
                <Flame className="w-4 h-4 text-[var(--color-error)] shrink-0" />
                <span>{t.terms.destructionTitle}</span>
              </div>
              <p className="text-[var(--color-text-secondary)] leading-relaxed pl-6">
                {t.terms.destructionDesc}
              </p>
            </div>
          </div>

          {/* Footer */}
          {isTermsGate ? (
            <form
              onSubmit={handleGateSubmit}
              className="pt-4 space-y-4 border-t border-[var(--color-border)]"
            >
              <label
                htmlFor="gate-terms-checkbox"
                className="flex items-start gap-3 p-3.5 rounded-[12px] bg-[var(--color-background-subtle)] border border-[var(--color-border-emphasized)] cursor-pointer select-none transition-colors hover:bg-[var(--color-overlay-hover)]"
              >
                <input
                  type="checkbox"
                  id="gate-terms-checkbox"
                  checked={hasAgreedCheck}
                  onChange={(e) => setHasAgreedCheck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--color-accent)] cursor-pointer shrink-0"
                />
                <span className="text-xs text-[var(--color-text-primary)] leading-relaxed">
                  {t.terms.checkboxLabel ||
                    'Я приймаю Умови використання та розумію політику безпеки (Zero-Knowledge & Zero Liability).'}
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={!hasAgreedCheck}
                  className="astryx-btn-primary h-10 px-6 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>{t.terms.continueBtn || 'Підтвердити та продовжити'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          ) : (
            <div className="pt-4 flex items-center justify-end border-t border-[var(--color-border)]">
              <button
                type="button"
                onClick={closeTerms}
                className="astryx-btn-primary h-9 px-5 text-xs"
              >
                {t.terms.closeBtn}
              </button>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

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
  Globe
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

  // Check if user previously accepted on this client
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(TERMS_STORAGE_KEY);
        setAlreadyAcceptedOnDevice(stored === 'true');
      } catch {}
    }
  }, [isTermsOpen]);

  // Handle ESC key: only allowed in review mode (NOT in gate mode)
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

  // Reset checkbox state when modal opens
  useEffect(() => {
    if (isTermsOpen) {
      setHasAgreedCheck(false);
    }
  }, [isTermsOpen]);

  if (!isTermsOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Prevent closing when in mandatory legal gate mode
    if (isTermsGate) {
      e.stopPropagation();
      return;
    }
    // If clicking directly on the backdrop in review mode, close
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
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#09090b]/98 p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.9)] backdrop-blur-2xl max-h-[88vh] overflow-y-auto space-y-6 text-zinc-200"
          role="dialog"
          aria-modal="true"
        >
          {/* Close Button - ONLY visible in normal review mode */}
          {!isTermsGate && (
            <button
              onClick={closeTerms}
              type="button"
              className="absolute top-5 right-5 p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Language Switcher — compact dropdown in top-left corner */}
          <div className="absolute top-5 left-5 z-10">
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsLangOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-600 text-zinc-400 hover:text-zinc-200 text-xs font-mono transition-colors"
                aria-label="Select language"
              >
                <Globe className="w-3 h-3" />
                <span>{LANG_OPTIONS.find((l) => l.code === lang)?.label ?? 'EN'}</span>
                <span className="text-zinc-600">▾</span>
              </button>
              <AnimatePresence>
                {isLangOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.1 }}
                    className="absolute top-full left-0 mt-1 w-28 rounded-xl border border-zinc-700 bg-zinc-950 shadow-xl overflow-hidden"
                  >
                    {LANG_OPTIONS.map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => { setLang(opt.code); setIsLangOpen(false); }}
                        className={`w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-mono transition-colors ${
                          lang === opt.code
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                        }`}
                      >
                        <span>{opt.flag}</span>
                        <span>{opt.label}</span>
                        {lang === opt.code && <span className="ml-auto text-emerald-400">✓</span>}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Header */}
          <div className="space-y-2 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono border ${
                isTermsGate 
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' 
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}>
                {isTermsGate ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                )}
                <span>
                  {isTermsGate 
                    ? (t.terms.gateBadge || "MANDATORY LEGAL & SECURITY GATE") 
                    : t.terms.badge}
                </span>
              </div>

              {!isTermsGate && alreadyAcceptedOnDevice && (
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{t.terms.acceptedBadge || "Accepted on this device"}</span>
                </div>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl font-bold font-mono text-white tracking-tight">
              {t.terms.title}
            </h2>
            <p className="text-xs text-zinc-400 font-sans leading-relaxed">
              {t.terms.subtitle}
            </p>
          </div>

          {/* Zero Liability Notice Banner */}
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-amber-300 text-xs font-mono">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong className="text-amber-200">ZERO-LIABILITY & ZERO-KNOWLEDGE ARCHITECTURE:</strong> The encryption key is derived strictly inside your browser and transmitted only inside the URL fragment (<code className="text-amber-100 font-semibold">#key=...</code>). Servers never receive, store, or log plaintext or keys. BurnNote operates on an ephemeral "as-is" basis and disclaims all liability for lost keys, unrecoverable data, or third-party misuse.
            </div>
          </div>

          {/* 4 Pillars of Legal & Security Terms */}
          <div className="space-y-3.5 text-xs font-mono">
            {/* 1. As Is / Zero Liability */}
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-1.5 hover:border-zinc-700/80 transition-colors">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{t.terms.asIsTitle}</span>
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-6">
                {t.terms.asIsDesc}
              </p>
            </div>

            {/* 2. Zero-Knowledge Guarantee */}
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-1.5 hover:border-zinc-700/80 transition-colors">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <Lock className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{t.terms.zkTitle}</span>
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-6">
                {t.terms.zkDesc}
              </p>
            </div>

            {/* 3. Sole User Content Responsibility */}
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-1.5 hover:border-zinc-700/80 transition-colors">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{t.terms.liabilityTitle}</span>
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-6">
                {t.terms.liabilityDesc}
              </p>
            </div>

            {/* 4. Irreversible Burn-on-Read Destruction */}
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-1.5 hover:border-zinc-700/80 transition-colors">
              <div className="font-semibold text-zinc-200 flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400 shrink-0" />
                <span>{t.terms.destructionTitle}</span>
              </div>
              <p className="text-zinc-400 font-sans leading-relaxed pl-6">
                {t.terms.destructionDesc}
              </p>
            </div>
          </div>

          {/* Gate or Review Mode Footer */}
          {isTermsGate ? (
            <form onSubmit={handleGateSubmit} className="pt-2 space-y-4 border-t border-zinc-800/80">
              {/* Interactive Checkbox */}
              <label 
                htmlFor="gate-terms-checkbox" 
                className="flex items-start gap-3 p-3 rounded-xl bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 cursor-pointer select-none transition-colors"
              >
                <input
                  type="checkbox"
                  id="gate-terms-checkbox"
                  checked={hasAgreedCheck}
                  onChange={(e) => setHasAgreedCheck(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-zinc-700 bg-zinc-950 text-orange-500 focus:ring-orange-500/30 focus:ring-offset-0 cursor-pointer shrink-0 accent-orange-500"
                />
                <span className="text-xs font-mono text-zinc-300 leading-relaxed">
                  {t.terms.checkboxLabel || "Я приймаю Умови використання та розумію політику безпеки (Zero-Knowledge & Zero Liability)."}
                </span>
              </label>

              {/* Action Button */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] font-mono text-zinc-500">
                  * Mandatory before accessing BurnNote
                </span>

                <button
                  type="submit"
                  disabled={!hasAgreedCheck}
                  className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl font-mono text-xs font-semibold transition-all ${
                    hasAgreedCheck
                      ? 'bg-zinc-100 hover:bg-white text-zinc-950 shadow-[0_0_20px_rgba(255,255,255,0.15)] active:scale-95 cursor-pointer'
                      : 'bg-zinc-800/60 text-zinc-500 border border-zinc-800 cursor-not-allowed opacity-60'
                  }`}
                >
                  <span>{t.terms.continueBtn || "Підтвердити та продовжити"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          ) : (
            <div className="pt-2 flex items-center justify-between border-t border-zinc-800/80">
              <div className="text-[11px] font-mono text-zinc-500">
                Direct URL: <code className="text-zinc-400">#key=...</code> fragment client boundary
              </div>

              <button
                type="button"
                onClick={closeTerms}
                className="px-5 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 font-mono text-xs font-semibold transition-all active:scale-95"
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

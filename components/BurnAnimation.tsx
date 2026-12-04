'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Flame, PlusCircle, ArrowRight, ShieldCheck, Send } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';

interface BurnAnimationProps {
  onComplete?: () => void;
  message?: string;
  noteId?: string;
}

export default function BurnAnimation({ message }: BurnAnimationProps) {
  const { t, lang } = useLanguage();
  const displayMsg = message || t.burnAnimation.destroyedDefaultDesc;

  return (
    <div className="relative flex flex-col items-center justify-center p-6 sm:p-12 text-center">
      {/* Crisp Architectural Seal */}
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="w-12 h-12 rounded-[6px] bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mb-5 text-[var(--color-error)]"
      >
        <Flame className="w-6 h-6" />
      </motion.div>

      {/* Title & Description */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06, duration: 0.2 }}
        className="space-y-2 max-w-md mb-7"
      >
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 astryx-badge-danger font-mono text-[11px] uppercase tracking-wider">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{t.burnAnimation.zeroTrace}</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[var(--color-text-primary)]">
          {t.burnAnimation.destroyedTitle}
        </h1>

        <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
          {displayMsg}
        </p>
      </motion.div>

      {/* Forensic Purge Receipt */}
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.12, duration: 0.2 }}
        className="w-full max-w-md astryx-panel p-4 text-left font-mono text-xs space-y-2 mb-7"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border)] text-[11px] text-[var(--color-text-tertiary)]">
          <span className="font-sans font-semibold text-[var(--color-text-primary)]">
            {t.burnAnimation.auditLogTitle}
          </span>
          <span className="text-[var(--color-success-text)] font-semibold uppercase">
            {t.burnAnimation.zeroTrace}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">{t.burnAnimation.payloadLine}</span>
          <span className="text-[var(--color-error-text)] font-semibold">
            {t.burnAnimation.purgedFromDb}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">
            {t.burnAnimation.clientBufferLine}
          </span>
          <span className="text-[var(--color-success-text)] font-semibold">
            {t.burnAnimation.zeroizedInMemory}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--color-text-secondary)]">{t.burnAnimation.statusLine}</span>
          <span className="text-[var(--color-text-tertiary)]">
            {t.burnAnimation.status404}
          </span>
        </div>
      </motion.div>

      {/* Viral Reply & Request CTAs */}
      <div className="flex flex-col items-center gap-3 w-full max-w-md">
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full">
          <Link href="/" className="astryx-btn-primary w-full sm:w-auto justify-center h-10 px-5 text-sm">
            <PlusCircle className="w-4 h-4" />
            <span>
              {lang === 'uk'
                ? 'Надіслати секрет у відповідь'
                : lang === 'pl'
                ? 'Wyślij sekret w odpowiedzi'
                : lang === 'de'
                ? 'Geheimnis zurücksenden'
                : 'Send a secret back'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <Link href="/request" className="astryx-btn-secondary w-full sm:w-auto justify-center h-10 px-4 text-xs">
            <Send className="w-3.5 h-3.5" />
            <span>
              {lang === 'uk'
                ? 'Запросити секрет'
                : lang === 'pl'
                ? 'Poproś o sekret'
                : lang === 'de'
                ? 'Geheimnis anfragen'
                : 'Request a secret'}
            </span>
          </Link>
        </div>

        <p className="font-mono text-[11px] text-[var(--color-text-tertiary)]">
          {lang === 'uk'
            ? 'Безкоштовно й без реєстрації · до 10 000 символів · файли до 5 МБ · захист паролем'
            : lang === 'pl'
            ? 'Za darmo, bez rejestracji · do 10 000 znaków · pliki do 5 MB · ochrona hasłem'
            : lang === 'de'
            ? 'Kostenlos, ohne Registrierung · bis 10.000 Zeichen · Dateien bis 5 MB · Passwortschutz'
            : 'Free, no signup · up to 10,000 chars · encrypted files up to 5 MB · password lock'}
        </p>
      </div>
    </div>
  );
}

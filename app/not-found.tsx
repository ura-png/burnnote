'use client';

import React from 'react';
import Link from 'next/link';
import { Home, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export default function NotFound() {
  const { t } = useLanguage();

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6">
      <div className="astryx-surface p-8 sm:p-12 max-w-md w-full space-y-6">
        <div className="w-12 h-12 rounded-2xl bg-[var(--color-error-bg)] border border-[var(--color-error-border)] flex items-center justify-center mx-auto text-[var(--color-error)]">
          <AlertCircle className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[var(--color-error-text)]">
            {t.notFound.badge}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em] text-[var(--color-text-primary)]">
            {t.notFound.title}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            {t.notFound.desc}
          </p>
        </div>

        <Link href="/" className="astryx-btn-primary h-10 px-5 text-sm">
          <Home className="w-4 h-4" />
          <span>{t.notFound.backHome}</span>
        </Link>
      </div>
    </div>
  );
}

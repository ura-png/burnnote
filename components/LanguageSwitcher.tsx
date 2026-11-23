'use client';

import React from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { Language } from '@/lib/i18n/translations';

const LANGUAGES: { code: Language; label: string; full: string }[] = [
  { code: 'en', label: 'EN', full: 'English' },
  { code: 'uk', label: 'УКР', full: 'Українська' },
  { code: 'pl', label: 'PL', full: 'Polski' },
  { code: 'de', label: 'DE', full: 'Deutsch' },
];

export default function LanguageSwitcher() {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-[var(--radius-element)] bg-[var(--color-background-subtle)] border border-[var(--color-border-emphasized)] text-xs"
      role="group"
      aria-label="Language Switcher"
    >
      {LANGUAGES.map((item) => {
        const isActive = lang === item.code;
        return (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            title={item.full}
            className={`px-2 py-0.5 rounded-[var(--radius-inner)] transition-colors font-mono text-[11px] ${
              isActive
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] font-semibold border border-[var(--color-border)]'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-transparent'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

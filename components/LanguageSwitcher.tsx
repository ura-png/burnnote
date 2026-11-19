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
      className="inline-flex items-center p-0.5 rounded-full bg-[var(--color-background-muted)] border border-[var(--color-border)] text-xs"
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
            className={`px-2.5 py-1 rounded-full transition-all text-[11px] font-medium ${
              isActive
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-sm font-semibold'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

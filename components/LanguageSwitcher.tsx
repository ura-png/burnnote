'use client';

import React from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { Language } from '@/lib/i18n/translations';
import { Globe } from 'lucide-react';

const LANGUAGES: { code: Language; label: string; full: string }[] = [
  { code: 'en', label: 'EN', full: 'English' },
  { code: 'uk', label: 'УКР', full: 'Українська' },
  { code: 'pl', label: 'POL', full: 'Polski' },
  { code: 'de', label: 'DEU', full: 'Deutsch' },
];

export default function LanguageSwitcher() {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-lg bg-zinc-900/80 border border-zinc-800/80 text-xs font-mono backdrop-blur-sm"
      role="group"
      aria-label="Language Switcher"
    >
      <div className="pl-1.5 pr-1 text-zinc-500 hidden md:flex items-center">
        <Globe className="w-3.5 h-3.5 text-zinc-400" />
      </div>

      <div className="flex items-center gap-0.5">
        {LANGUAGES.map((item) => {
          const isActive = lang === item.code;
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              title={item.full}
              className={`px-2 py-1 rounded-md transition-all text-[11px] font-medium tracking-wider ${
                isActive
                  ? 'bg-zinc-800 text-emerald-400 border border-emerald-500/30 shadow-[0_0_8px_rgba(16,185,129,0.15)] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

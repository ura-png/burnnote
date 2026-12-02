'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { translations, Language, TranslationKey } from '@/lib/i18n/translations';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationKey;
}

const SUPPORTED_LANGUAGES: Language[] = ['en', 'uk', 'pl', 'de'];

const LanguageContext = createContext<LanguageContextType>({
  lang: 'en',
  setLang: () => {},
  t: translations.en,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>('en');

  useEffect(() => {
    try {
      const savedLang = localStorage.getItem('burnnote_lang') as Language;
      if (savedLang && SUPPORTED_LANGUAGES.includes(savedLang)) {
        setLangState(savedLang);
      } else {
        // Detect browser preference, default to 'en'
        const navLang = navigator.language?.toLowerCase() || '';
        if (navLang.startsWith('uk')) {
          setLangState('uk');
        } else if (navLang.startsWith('pl')) {
          setLangState('pl');
        } else if (navLang.startsWith('de')) {
          setLangState('de');
        } else {
          setLangState('en');
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      document.documentElement.lang = lang;
    } catch {}
  }, [lang]);

  const setLang = (newLang: Language) => {
    if (!SUPPORTED_LANGUAGES.includes(newLang)) return;
    setLangState(newLang);
    try {
      localStorage.setItem('burnnote_lang', newLang);
      const secureAttr =
        typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `burnnote_lang=${newLang}; path=/; max-age=31536000; SameSite=Lax${secureAttr}`;
    } catch {}
  };

  const t = translations[lang] || translations.en;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

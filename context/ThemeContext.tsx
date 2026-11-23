'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type AstryxThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'burnnote_astryx_theme';

interface ThemeContextValue {
  theme: AstryxThemeMode;
  setTheme: (mode: AstryxThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  toggleTheme: () => {},
});

function applyThemeToDocument(mode: AstryxThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.dataset.astryxTheme = 'neutral';
  root.style.colorScheme = mode;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AstryxThemeMode>('light');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        setThemeState(saved);
        applyThemeToDocument(saved);
        return;
      }
      const attr = document.documentElement.dataset.theme;
      if (attr === 'dark' || attr === 'light') {
        setThemeState(attr);
        return;
      }
    } catch {}
    applyThemeToDocument('light');
  }, []);

  const setTheme = (mode: AstryxThemeMode) => {
    setThemeState(mode);
    applyThemeToDocument(mode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {}
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

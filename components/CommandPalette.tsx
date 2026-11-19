'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  PlusCircle,
  KeyRound,
  Trash2,
  Shield,
  FileText,
  Globe,
  CornerDownLeft,
  X,
  Check,
  EyeOff,
  Zap,
  Sun,
  Moon,
} from 'lucide-react';
import { useModals } from '@/context/ModalContext';
import { useLanguage } from '@/context/LanguageContext';
import { useTheme } from '@/context/ThemeContext';
import { generateSecurePassword } from '@/lib/security-and-crypto';

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  icon: React.ReactNode;
  shortcut?: string;
  action: () => void;
}

export default function CommandPalette() {
  const router = useRouter();
  const { isCommandPaletteOpen, closeCommandPalette, openSecurityArch, openTerms } = useModals();
  const { lang, setLang, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copiedPass, setCopiedPass] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isCommandPaletteOpen) {
      setQuery('');
      setSelectedIndex(0);
      setCopiedPass(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isCommandPaletteOpen]);

  const commands: CommandItem[] = useMemo(() => {
    return [
      {
        id: 'new-note',
        title: t.commandPalette.actionNewNote,
        subtitle: 'Start a new zero-knowledge encrypted secret note',
        category: t.commandPalette.sectionActions,
        icon: <PlusCircle className="w-4 h-4" />,
        shortcut: 'Cmd+N',
        action: () => {
          closeCommandPalette();
          router.push('/');
          setTimeout(() => {
            const textarea = document.querySelector('textarea') as HTMLTextAreaElement | null;
            if (textarea) textarea.focus();
          }, 150);
        },
      },
      {
        id: 'toggle-theme',
        title: theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme',
        subtitle: 'Toggle Astryx editorial light and obsidian dark appearance',
        category: t.commandPalette.sectionActions,
        icon: theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />,
        shortcut: theme === 'light' ? 'Dark' : 'Light',
        action: () => {
          toggleTheme();
          closeCommandPalette();
        },
      },
      {
        id: 'generate-password',
        title: t.commandPalette.actionGeneratePassword,
        subtitle: copiedPass
          ? t.commandPalette.actionCopyPasswordSuccess
          : 'Generate 24-char crypto-secure random password & copy',
        category: t.commandPalette.sectionActions,
        icon: copiedPass ? <Check className="w-4 h-4 text-[var(--color-success)]" /> : <KeyRound className="w-4 h-4" />,
        shortcut: 'Gen',
        action: () => {
          const pass = generateSecurePassword(24);
          navigator.clipboard.writeText(pass);
          setCopiedPass(true);
          window.dispatchEvent(
            new CustomEvent('burnnote:generated-password', { detail: { password: pass } })
          );
          setTimeout(() => {
            closeCommandPalette();
          }, 900);
        },
      },
      {
        id: 'toggle-privacy',
        title: t.commandPalette.actionTogglePrivacy,
        subtitle: 'Protect screen from shoulder-surfing in public environments',
        category: t.commandPalette.sectionActions,
        icon: <EyeOff className="w-4 h-4" />,
        shortcut: 'Mask',
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:toggle-privacy'));
          closeCommandPalette();
        },
      },
      {
        id: 'clear-draft',
        title: 'Clear secret draft',
        subtitle: 'Wipe current secret draft text and reset form inputs',
        category: t.commandPalette.sectionActions,
        icon: <Trash2 className="w-4 h-4 text-[var(--color-error)]" />,
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:clear-draft'));
          closeCommandPalette();
        },
      },
      {
        id: 'request-secret',
        title: lang === 'uk' ? 'Запросити секрет у клієнта' : 'Request a Secret Link',
        subtitle:
          lang === 'uk'
            ? 'Створити посилання-запит для зворотного отримання пароля або ключа'
            : 'Generate a secure link for someone to send you credentials',
        category: t.commandPalette.sectionActions,
        icon: <KeyRound className="w-4 h-4" />,
        shortcut: 'Req',
        action: () => {
          closeCommandPalette();
          router.push('/request');
        },
      },
      {
        id: 'pricing',
        title: t.commandPalette.actionPricing,
        subtitle: 'View PRO plans, 50MB files & extended TTL limits',
        category: t.commandPalette.sectionActions,
        icon: <Zap className="w-4 h-4" />,
        shortcut: 'Pro',
        action: () => {
          closeCommandPalette();
          router.push('/pricing');
        },
      },
      {
        id: 'architecture',
        title: t.commandPalette.actionHowItWorks,
        subtitle: 'Принципи наскрізного шифрування та автознищення даних',
        category: t.commandPalette.sectionLegal,
        icon: <Shield className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          openSecurityArch();
        },
      },
      {
        id: 'contact-support',
        title: lang === 'uk' ? 'Написати в підтримку (burnnote.support@proton.me)' : 'Contact Support (burnnote.support@proton.me)',
        subtitle:
          lang === 'uk'
            ? 'Зворотний зв’язок, питання щодо тарифів або безпеки'
            : 'Feedback, billing help, or security inquiries',
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          window.location.href = 'mailto:burnnote.support@proton.me';
        },
      },
      {
        id: 'terms',
        title: t.commandPalette.actionTerms,
        subtitle: 'Legal disclaimer, zero-liability & end-user responsibilities',
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          openTerms();
        },
      },
      {
        id: 'lang-en',
        title: `${t.commandPalette.sectionLanguage}: English (EN)`,
        subtitle: 'Default international developer language',
        category: t.commandPalette.sectionLanguage,
        icon: <Globe className="w-4 h-4" />,
        shortcut: lang === 'en' ? 'Active' : undefined,
        action: () => {
          setLang('en');
          closeCommandPalette();
        },
      },
      {
        id: 'lang-uk',
        title: `${t.commandPalette.sectionLanguage}: Українська (UK)`,
        subtitle: 'Український інтерфейс',
        category: t.commandPalette.sectionLanguage,
        icon: <Globe className="w-4 h-4" />,
        shortcut: lang === 'uk' ? 'Active' : undefined,
        action: () => {
          setLang('uk');
          closeCommandPalette();
        },
      },
      {
        id: 'lang-pl',
        title: `${t.commandPalette.sectionLanguage}: Polski (PL)`,
        subtitle: 'Interfejs w języku polskim',
        category: t.commandPalette.sectionLanguage,
        icon: <Globe className="w-4 h-4" />,
        shortcut: lang === 'pl' ? 'Active' : undefined,
        action: () => {
          setLang('pl');
          closeCommandPalette();
        },
      },
      {
        id: 'lang-de',
        title: `${t.commandPalette.sectionLanguage}: Deutsch (DE)`,
        subtitle: 'Deutsche Benutzeroberfläche',
        category: t.commandPalette.sectionLanguage,
        icon: <Globe className="w-4 h-4" />,
        shortcut: lang === 'de' ? 'Active' : undefined,
        action: () => {
          setLang('de');
          closeCommandPalette();
        },
      },
    ];
  }, [
    t,
    closeCommandPalette,
    router,
    copiedPass,
    openSecurityArch,
    openTerms,
    lang,
    setLang,
    theme,
    toggleTheme,
  ]);

  const filteredCommands = useMemo(() => {
    if (!query.trim()) return commands;
    const lower = query.toLowerCase().trim();
    return commands.filter(
      (c) =>
        c.title.toLowerCase().includes(lower) ||
        c.subtitle.toLowerCase().includes(lower) ||
        c.category.toLowerCase().includes(lower)
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isCommandPaletteOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeCommandPalette();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % (filteredCommands.length || 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + (filteredCommands.length || 1)) % (filteredCommands.length || 1)
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredCommands[selectedIndex]) {
          filteredCommands[selectedIndex].action();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, closeCommandPalette, filteredCommands, selectedIndex]);

  if (!isCommandPaletteOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closeCommandPalette();
        }}
        className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: -6 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="relative w-full max-w-xl astryx-popover overflow-hidden flex flex-col max-h-[75vh]"
        >
          {/* Search Bar */}
          <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--color-border)]">
            <Search className="w-4 h-4 text-[var(--color-text-tertiary)] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.commandPalette.searchPlaceholder}
              className="w-full bg-transparent text-sm text-[var(--color-text-primary)] placeholder-[var(--color-text-tertiary)] focus:outline-none"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded-full bg-[var(--color-background-muted)] text-[10px] font-mono text-[var(--color-text-secondary)]">
                {t.commandPalette.escToClose}
              </span>
              <button
                type="button"
                onClick={closeCommandPalette}
                aria-label="Close command palette"
                className="p-1 rounded-full text-[var(--color-text-tertiary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Commands List */}
          <div ref={listRef} className="overflow-y-auto p-2 space-y-0.5">
            {filteredCommands.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--color-text-tertiary)]">
                No commands matching &quot;{query}&quot;
              </div>
            ) : (
              filteredCommands.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.action}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[12px] text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--color-background-muted)] text-[var(--color-text-primary)]'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`p-2 rounded-[10px] ${
                          isSelected
                            ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-sm'
                            : 'bg-[var(--color-background-subtle)] text-[var(--color-text-secondary)]'
                        }`}
                      >
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate text-[var(--color-text-primary)]">
                          {item.title}
                        </div>
                        <div className="text-xs text-[var(--color-text-secondary)] truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.shortcut && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[var(--color-background-surface)] text-[var(--color-text-secondary)] border border-[var(--color-border)]">
                          {item.shortcut}
                        </span>
                      )}
                      {isSelected && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Bar */}
          <div className="px-4 py-2.5 border-t border-[var(--color-border)] bg-[var(--color-background-subtle)] flex items-center justify-between text-[11px] text-[var(--color-text-tertiary)]">
            <div className="flex items-center gap-3 font-mono">
              <span>↑↓ {t.commandPalette.navigateHint}</span>
              <span>↵ {t.commandPalette.selectHint}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[var(--color-success-text)] font-medium">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--color-success)]" />
              <span>AES-256-GCM Zero-Knowledge</span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

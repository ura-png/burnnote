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
} from 'lucide-react';
import { useModals } from '@/context/ModalContext';
import { useLanguage } from '@/context/LanguageContext';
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

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copiedPass, setCopiedPass] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Focus input when modal opens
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
        subtitle: 'Start a new Zero-Knowledge encrypted secret note',
        category: t.commandPalette.sectionActions,
        icon: <PlusCircle className="w-4 h-4 text-emerald-400" />,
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
        id: 'generate-password',
        title: t.commandPalette.actionGeneratePassword,
        subtitle: copiedPass ? t.commandPalette.actionCopyPasswordSuccess : 'Generate 24-char crypto-secure random password & copy',
        category: t.commandPalette.sectionActions,
        icon: copiedPass ? <Check className="w-4 h-4 text-emerald-400" /> : <KeyRound className="w-4 h-4 text-amber-400" />,
        shortcut: 'Gen',
        action: () => {
          const pass = generateSecurePassword(24);
          navigator.clipboard.writeText(pass);
          setCopiedPass(true);
          window.dispatchEvent(new CustomEvent('burnnote:generated-password', { detail: { password: pass } }));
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
        icon: <EyeOff className="w-4 h-4 text-indigo-400" />,
        shortcut: 'Mask',
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:toggle-privacy'));
          closeCommandPalette();
        },
      },
      {
        id: 'clear-draft',
        title: 'Clear Secret Draft',
        subtitle: 'Wipe current secret draft text and reset form inputs',
        category: t.commandPalette.sectionActions,
        icon: <Trash2 className="w-4 h-4 text-rose-400" />,
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:clear-draft'));
          closeCommandPalette();
        },
      },
      {
        id: 'pricing',
        title: t.commandPalette.actionPricing,
        subtitle: 'View PRO plans, 50MB files & extended TTL limits',
        category: t.commandPalette.sectionActions,
        icon: <Zap className="w-4 h-4 text-amber-400" />,
        shortcut: 'Pro',
        action: () => {
          closeCommandPalette();
          router.push('/pricing');
        },
      },
      {
        id: 'architecture',
        title: t.commandPalette.actionHowItWorks,
        subtitle: 'Zero-Knowledge diagram, AES-256-GCM & PBKDF2 data flow',
        category: t.commandPalette.sectionLegal,
        icon: <Shield className="w-4 h-4 text-cyan-400" />,
        action: () => {
          closeCommandPalette();
          openSecurityArch();
        },
      },
      {
        id: 'terms',
        title: t.commandPalette.actionTerms,
        subtitle: 'Legal disclaimer, zero-liability & end-user responsibilities',
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4 text-zinc-400" />,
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
        icon: <Globe className="w-4 h-4 text-cyan-400" />,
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
        icon: <Globe className="w-4 h-4 text-amber-400" />,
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
        icon: <Globe className="w-4 h-4 text-rose-400" />,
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
        icon: <Globe className="w-4 h-4 text-amber-500" />,
        shortcut: lang === 'de' ? 'Active' : undefined,
        action: () => {
          setLang('de');
          closeCommandPalette();
        },
      },
    ];
  }, [t, closeCommandPalette, router, copiedPass, openSecurityArch, openTerms, lang, setLang]);

  // Filter commands by search query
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

  // Keep selected index in bounds
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Keyboard navigation inside palette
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
        setSelectedIndex((prev) => (prev - 1 + (filteredCommands.length || 1)) % (filteredCommands.length || 1));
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
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: -10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: -10 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className="relative w-full max-w-xl rounded-2xl border border-zinc-800 bg-[#09090b]/98 shadow-[0_25px_80px_rgba(0,0,0,0.85)] backdrop-blur-2xl overflow-hidden flex flex-col max-h-[75vh]"
        >
          {/* Top Search Bar */}
          <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-800/80 bg-zinc-900/40">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.commandPalette.searchPlaceholder}
              className="w-full bg-transparent text-sm font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-1.5 py-0.5 rounded border border-zinc-700 bg-zinc-800/60 text-[10px] font-mono text-zinc-400">
                {t.commandPalette.escToClose}
              </span>
              <button
                type="button"
                onClick={closeCommandPalette}
                className="p-1 rounded text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Commands List */}
          <div ref={listRef} className="overflow-y-auto p-2 space-y-1 divide-y divide-zinc-900/50">
            {filteredCommands.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono text-zinc-500">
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
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all font-mono text-xs ${
                      isSelected
                        ? 'bg-zinc-800/90 text-white shadow-sm border border-zinc-700/60'
                        : 'text-zinc-300 hover:bg-zinc-900/60 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-1.5 rounded-lg ${isSelected ? 'bg-zinc-900 text-white' : 'bg-zinc-900/60 text-zinc-400'}`}>
                        {item.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium truncate text-zinc-100">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate font-sans">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.shortcut && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-900/80 text-zinc-400 border border-zinc-800">
                          {item.shortcut}
                        </span>
                      )}
                      {isSelected && (
                        <CornerDownLeft className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Bar */}
          <div className="px-4 py-2 border-t border-zinc-800/80 bg-zinc-950/80 flex items-center justify-between text-[11px] font-mono text-zinc-500">
            <div className="flex items-center gap-3">
              <span>↑↓ {t.commandPalette.navigateHint}</span>
              <span>↵ {t.commandPalette.selectHint}</span>
            </div>
            <div className="text-[10px] text-emerald-400/90 flex items-center gap-1.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>AES-256-GCM Zero-Knowledge</span>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

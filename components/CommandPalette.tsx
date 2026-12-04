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
    const cp = {
      en: {
        newNoteSub: 'Start a new encrypted self-destructing note',
        toDark: 'Switch to dark theme',
        toLight: 'Switch to light theme',
        themeSub: 'Switch between light and dark appearance',
        darkShort: 'Dark',
        lightShort: 'Light',
        genSub: 'Generate a strong 24-character password and copy it',
        privacySub: 'Blur secret text on screen in public places',
        clearTitle: 'Clear secret draft',
        clearSub: 'Wipe current note text and reset form fields',
        reqTitle: 'Request a secret link',
        reqSub: 'Create a link so someone can securely send you a password or key',
        pricingSub: 'View PRO & Enterprise limits, files up to 250 MB and flexible timers',
        archSub: 'Browser-side AES-256-GCM encryption and permanent deletion',
        supportTitle: 'Contact Support (burnnote.support@proton.me)',
        supportSub: 'Feedback, billing questions, or security inquiries',
        termsSub: 'Zero-knowledge privacy terms and user responsibilities',
        activeShort: 'Active',
        langEnSub: 'English interface',
      },
      uk: {
        newNoteSub: 'Створити нову зашифровану самознищувану нотатку',
        toDark: 'Увімкнути темну тему',
        toLight: 'Увімкнути світлу тему',
        themeSub: 'Перемикання між світлим і темним оформленням',
        darkShort: 'Темна',
        lightShort: 'Світла',
        genSub: 'Згенерувати надійний 24-символьний пароль і скопіювати',
        privacySub: 'Приховати текст на екрані від сторонніх очей',
        clearTitle: 'Очистити чернетку',
        clearSub: 'Стерти введений текст і скинути поля форми',
        reqTitle: 'Запросити секрет у клієнта',
        reqSub: 'Створити посилання-запит для зворотного отримання пароля або ключа',
        pricingSub: 'Переглянути PRO та Enterprise: файли до 250 МБ і гнучкі таймери',
        archSub: 'Шифрування AES-256-GCM у браузері та видалення назавжди',
        supportTitle: 'Написати в підтримку (burnnote.support@proton.me)',
        supportSub: 'Зворотний зв’язок, питання щодо тарифів або безпеки',
        termsSub: 'Умови конфіденційності Zero-Knowledge та відповідальність',
        activeShort: 'Активна',
        langEnSub: 'Англійський інтерфейс',
      },
      pl: {
        newNoteSub: 'Utwórz nową zaszyfrowaną samozacierającą się notatkę',
        toDark: 'Przełącz na ciemny motyw',
        toLight: 'Przełącz na jasny motyw',
        themeSub: 'Przełącz między jasnym a ciemnym wyglądem',
        darkShort: 'Ciemny',
        lightShort: 'Jasny',
        genSub: 'Wygeneruj silne 24-znakowe hasło i skopiuj do schowka',
        privacySub: 'Rozmyj tekst na ekranie w miejscach publicznych',
        clearTitle: 'Wyczyść szkic notatki',
        clearSub: 'Usuń wpisany tekst i zresetuj pola formularza',
        reqTitle: 'Poproś o sekret',
        reqSub: 'Utwórz link, aby ktoś mógł bezpiecznie przesłać Ci hasło lub klucz',
        pricingSub: 'Zobacz plany PRO i Enterprise: pliki do 250 MB i elastyczny czas życia',
        archSub: 'Szyfrowanie AES-256-GCM w przeglądarce i trwałe usuwanie',
        supportTitle: 'Kontakt ze wsparciem (burnnote.support@proton.me)',
        supportSub: 'Opinie, pytania o płatności lub bezpieczeństwo',
        termsSub: 'Zasady prywatności Zero-Knowledge i regulamin',
        activeShort: 'Aktywny',
        langEnSub: 'Interfejs w języku angielskim',
      },
      de: {
        newNoteSub: 'Neue verschlüsselte selbstzerstörende Notiz erstellen',
        toDark: 'Zum dunklen Design wechseln',
        toLight: 'Zum hellen Design wechseln',
        themeSub: 'Zwischen hellem und dunklem Erscheinungsbild wechseln',
        darkShort: 'Dunkel',
        lightShort: 'Hell',
        genSub: 'Starkes 24-Zeichen-Passwort generieren und kopieren',
        privacySub: 'Text auf dem Bildschirm vor fremden Blicken schützen',
        clearTitle: 'Entwurf leeren',
        clearSub: 'Aktuellen Notiztext löschen und Formular zurücksetzen',
        reqTitle: 'Geheimnis anfragen',
        reqSub: 'Link erstellen, über den Ihnen jemand sicher ein Passwort senden kann',
        pricingSub: 'PRO- & Enterprise-Tarife, Dateien bis 250 MB und flexible Timer',
        archSub: 'AES-256-GCM-Verschlüsselung im Browser und dauerhafte Löschung',
        supportTitle: 'Support kontaktieren (burnnote.support@proton.me)',
        supportSub: 'Feedback, Fragen zu Tarifen oder zur Sicherheit',
        termsSub: 'Zero-Knowledge-Datenschutz und Nutzungsbedingungen',
        activeShort: 'Aktiv',
        langEnSub: 'Englische Benutzeroberfläche',
      },
    }[lang];

    return [
      {
        id: 'new-note',
        title: t.commandPalette.actionNewNote,
        subtitle: cp.newNoteSub,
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
        title: theme === 'light' ? cp.toDark : cp.toLight,
        subtitle: cp.themeSub,
        category: t.commandPalette.sectionActions,
        icon: theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />,
        shortcut: theme === 'light' ? cp.darkShort : cp.lightShort,
        action: () => {
          toggleTheme();
          closeCommandPalette();
        },
      },
      {
        id: 'generate-password',
        title: t.commandPalette.actionGeneratePassword,
        subtitle: copiedPass ? t.commandPalette.actionCopyPasswordSuccess : cp.genSub,
        category: t.commandPalette.sectionActions,
        icon: copiedPass ? <Check className="w-4 h-4 text-[var(--color-success)]" /> : <KeyRound className="w-4 h-4" />,
        shortcut: 'Gen',
        action: () => {
          const pass = generateSecurePassword(24);
          navigator.clipboard?.writeText(pass).catch(() => {});
          // Auto-clear generated password from OS clipboard after 30 seconds
          setTimeout(() => {
            navigator.clipboard?.writeText('').catch(() => {});
          }, 30_000);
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
        subtitle: cp.privacySub,
        category: t.commandPalette.sectionActions,
        icon: <EyeOff className="w-4 h-4" />,
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:toggle-privacy'));
          closeCommandPalette();
        },
      },
      {
        id: 'clear-draft',
        title: cp.clearTitle,
        subtitle: cp.clearSub,
        category: t.commandPalette.sectionActions,
        icon: <Trash2 className="w-4 h-4 text-[var(--color-error)]" />,
        action: () => {
          window.dispatchEvent(new CustomEvent('burnnote:clear-draft'));
          closeCommandPalette();
        },
      },
      {
        id: 'request-secret',
        title: cp.reqTitle,
        subtitle: cp.reqSub,
        category: t.commandPalette.sectionActions,
        icon: <KeyRound className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/request');
        },
      },
      {
        id: 'pricing',
        title: t.commandPalette.actionPricing,
        subtitle: cp.pricingSub,
        category: t.commandPalette.sectionActions,
        icon: <Zap className="w-4 h-4" />,
        shortcut: 'Pro',
        action: () => {
          closeCommandPalette();
          router.push('/pricing');
        },
      },
      {
        id: 'trust-center',
        title:
          lang === 'uk'
            ? 'Центр довіри та жива перевірка (/trust)'
            : lang === 'pl'
            ? 'Centrum zaufania i test na żywo (/trust)'
            : lang === 'de'
            ? 'Trust-Center & Live-Prüfung (/trust)'
            : 'Trust & Live Verification Center (/trust)',
        subtitle:
          lang === 'uk'
            ? 'Інтерактивна пісочниця AES-256-GCM, аудит заголовків і модель загроз'
            : lang === 'pl'
            ? 'Interaktywna piaskownica AES-256-GCM, audyt nagłówków i model zagrożeń'
            : lang === 'de'
            ? 'Interaktive AES-256-GCM-Sandbox, Header-Audit & Bedrohungsmodell'
            : 'Interactive AES-256-GCM sandbox, live header audit & threat model',
        category: t.commandPalette.sectionLegal,
        icon: <Shield className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/trust');
        },
      },
      {
        id: 'architecture',
        title: t.commandPalette.actionHowItWorks,
        subtitle: cp.archSub,
        category: t.commandPalette.sectionLegal,
        icon: <Shield className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          openSecurityArch();
        },
      },
      {
        id: 'contact-support',
        title: cp.supportTitle,
        subtitle: cp.supportSub,
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          window.location.href = 'mailto:burnnote.support@proton.me';
        },
      },
      {
        id: 'password-generator-tool',
        title:
          lang === 'uk'
            ? 'Генератор паролів + миттєва відправка (/tools/password-generator)'
            : lang === 'pl'
            ? 'Generator haseł WebCrypto (/tools/password-generator)'
            : lang === 'de'
            ? 'Passwort-Generator WebCrypto (/tools/password-generator)'
            : 'WebCrypto Password Generator (/tools/password-generator)',
        subtitle:
          lang === 'uk'
            ? 'Локальна генерація CSPRNG і передача в 1 клік через BurnNote'
            : lang === 'pl'
            ? 'Lokalne generowanie CSPRNG i wysyłka jednym kliknięciem'
            : lang === 'de'
            ? 'Lokale CSPRNG-Erzeugung & 1-Klick-Versand über BurnNote'
            : 'Generate strong local CSPRNG passwords & send via BurnNote in 1 click',
        category: t.commandPalette.sectionActions,
        icon: <KeyRound className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/tools/password-generator');
        },
      },
      {
        id: 'compare',
        title:
          lang === 'uk'
            ? 'Порівняння: BurnNote vs Privnote vs OneTimeSecret (/compare)'
            : lang === 'pl'
            ? 'Porównanie: BurnNote vs Privnote vs OneTimeSecret (/compare)'
            : lang === 'de'
            ? 'Vergleich: BurnNote vs. Privnote vs. OneTimeSecret (/compare)'
            : 'Compare: BurnNote vs Privnote vs OneTimeSecret (/compare)',
        subtitle:
          lang === 'uk'
            ? 'Детальна таблиця відмінностей шифрування, файлів і захисту від ботів'
            : lang === 'pl'
            ? 'Szczegółowe porównanie szyfrowania, plików i ochrony przed botami'
            : lang === 'de'
            ? 'Technischer Vergleich von Verschlüsselung, Dateien & Bot-Schutz'
            : 'Technical comparison of encryption, encrypted files & bot protection',
        category: t.commandPalette.sectionLegal,
        icon: <Shield className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/compare');
        },
      },
      {
        id: 'guides',
        title:
          lang === 'uk'
            ? 'Інструкції: як безпечно передавати паролі та .env (/guides)'
            : lang === 'pl'
            ? 'Poradniki: jak bezpiecznie przesyłać hasła i .env (/guides)'
            : lang === 'de'
            ? 'Anleitungen: Passwörter & .env sicher teilen (/guides)'
            : 'Guides: Share Passwords, .env & API Keys Safely (/guides)',
        subtitle:
          lang === 'uk'
            ? 'Покрокові сценарії: .env, Split-Key 2FA, запит у клієнта, захист від ботів'
            : lang === 'pl'
            ? 'Scenariusze krok po kroku: .env, Split-Key 2FA, prośba o sekret'
            : lang === 'de'
            ? 'Praxis-Anleitungen: .env, Split-Key 2FA & Kunden-Anfragen'
            : 'Step-by-step playbooks for .env, Split-Key 2FA, client requests & bots',
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/guides');
        },
      },
      {
        id: 'privacy-policy',
        title:
          lang === 'uk'
            ? 'Політика конфіденційності та список cookies (/privacy)'
            : lang === 'pl'
            ? 'Polityka prywatności i lista cookies (/privacy)'
            : lang === 'de'
            ? 'Datenschutz & Cookie-Verzeichnis (/privacy)'
            : 'Privacy Policy & Cookie Inventory (/privacy)',
        subtitle:
          lang === 'uk'
            ? 'Повний прозорий перелік усіх даних і ключів браузера (0 рекламних трекерів)'
            : lang === 'pl'
            ? 'Pełna lista kluczy przeglądarki i zasada Zero-Logging (0 trackerów reklamowych)'
            : lang === 'de'
            ? 'Vollständiges Verzeichnis aller Browser-Schlüssel (0 Werbe-Tracker)'
            : 'Complete transparent inventory of every browser key & cookie (0 ad trackers)',
        category: t.commandPalette.sectionLegal,
        icon: <FileText className="w-4 h-4" />,
        action: () => {
          closeCommandPalette();
          router.push('/privacy');
        },
      },
      {
        id: 'terms',
        title: t.commandPalette.actionTerms,
        subtitle: cp.termsSub,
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
        subtitle: cp.langEnSub,
        category: t.commandPalette.sectionLanguage,
        icon: <Globe className="w-4 h-4" />,
        shortcut: lang === 'en' ? cp.activeShort : undefined,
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
        shortcut: lang === 'uk' ? cp.activeShort : undefined,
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
        shortcut: lang === 'pl' ? cp.activeShort : undefined,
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
        shortcut: lang === 'de' ? cp.activeShort : undefined,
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
          className="relative w-full max-w-xl astryx-popover overflow-hidden flex flex-col max-h-[80dvh] overscroll-contain"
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

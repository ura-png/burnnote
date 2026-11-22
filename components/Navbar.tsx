'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Flame,
  User,
  Crown,
  Shield,
  ArrowLeft,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  Send,
  ShieldCheck,
  CreditCard,
} from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';
import { useTheme } from '@/context/ThemeContext';

export default function Navbar() {
  const pathname = usePathname();
  const { t, lang } = useLanguage();
  const { user, isPro, isEnterprise, openAuthModal, openAccountModal } = useAuth();
  const { toggleCommandPalette, openSecurityArch } = useModals();
  const { theme, toggleTheme } = useTheme();
  const [isAdmin, setIsAdmin] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const mobileLabels = {
    create:
      lang === 'uk'
        ? 'Створити'
        : lang === 'pl'
        ? 'Utwórz'
        : lang === 'de'
        ? 'Erstellen'
        : 'Create',
    requestShort:
      lang === 'uk'
        ? 'Запит'
        : lang === 'pl'
        ? 'Poproś'
        : lang === 'de'
        ? 'Anfragen'
        : 'Request',
    requestFull:
      lang === 'uk'
        ? 'Запросити секрет'
        : lang === 'pl'
        ? 'Poproś o sekret'
        : lang === 'de'
        ? 'Geheimnis anfragen'
        : 'Request Secret',
    securityShort:
      lang === 'uk'
        ? 'Безпека'
        : lang === 'pl'
        ? 'Bezpieczeństwo'
        : lang === 'de'
        ? 'Sicherheit'
        : 'Security',
    language:
      lang === 'uk'
        ? 'Мова'
        : lang === 'pl'
        ? 'Język'
        : lang === 'de'
        ? 'Sprache'
        : 'Language',
    menu:
      lang === 'uk'
        ? 'Меню'
        : lang === 'pl'
        ? 'Menu'
        : lang === 'de'
        ? 'Menü'
        : 'Menu',
  };

  useEffect(() => {
    let active = true;
    // Only check admin session when the authenticated user changes or when visiting /security,
    // avoiding a serverless invocation on every client-side route navigation for guest visitors.
    if (!user?.id && !pathname?.startsWith('/security')) {
      setIsAdmin(false);
      return () => {
        active = false;
      };
    }
    fetch('/api/admin/auth', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data) => {
        if (active) setIsAdmin(Boolean(data?.authenticated));
      })
      .catch(() => {
        if (active) setIsAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, pathname?.startsWith('/security')]);

  const isOnAdminPage = pathname?.startsWith('/security');

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--color-border)] bg-[var(--color-background-body)]/95 backdrop-blur-sm transition-colors">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Brand Wordmark + Primary Nav */}
        <div className="flex items-center gap-4 sm:gap-6 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 sm:gap-2.5 group shrink-0"
          >
            <div className="w-8 h-8 rounded-[10px] bg-[var(--color-accent)] text-[var(--color-on-accent)] flex items-center justify-center transition-transform duration-150 group-hover:scale-[1.03]">
              <Flame className="w-4 h-4" />
            </div>
            <span className="font-semibold text-[15px] tracking-[-0.02em] text-[var(--color-text-primary)]">
              BurnNote
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
            <Link
              href="/request"
              className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                pathname === '/request'
                  ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] font-medium'
              }`}
            >
              {lang === 'uk'
                ? 'Запросити секрет'
                : lang === 'pl'
                ? 'Poproś o sekret'
                : lang === 'de'
                ? 'Geheimnis anfragen'
                : 'Request Secret'}
            </Link>

            <Link
              href="/pricing"
              className={`px-3 py-1.5 rounded-full text-sm transition-colors ${
                pathname === '/pricing'
                  ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] font-medium'
              }`}
            >
              {t.nav.pricing}
            </Link>

            <button
              type="button"
              onClick={openSecurityArch}
              className="px-3 py-1.5 rounded-full text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
            >
              {t.nav.cipherBadge}
            </button>
          </nav>
        </div>

        {/* Center/Right Utilities */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Command Palette Trigger (Astryx Search Pill) */}
          <button
            type="button"
            onClick={toggleCommandPalette}
            className="hidden lg:flex items-center gap-2.5 h-9 pl-3.5 pr-2.5 rounded-full bg-[var(--color-background-surface)] border border-[var(--color-border-emphasized)] hover:bg-[var(--color-overlay-hover)] text-xs text-[var(--color-text-secondary)] transition-colors"
            title="Command Palette (Cmd+K / Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-[var(--color-text-tertiary)]" />
            <span>{t.nav.commandPaletteBtn}</span>
            <kbd className="px-1.5 py-0.5 rounded-full bg-[var(--color-background-muted)] text-[10px] font-mono text-[var(--color-text-secondary)]">
              ⌘K
            </kbd>
          </button>

          {/* Admin-only quick switcher (invisible to non-admin visitors) */}
          {isAdmin && (
            <Link
              href={isOnAdminPage ? '/' : '/security'}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold transition-colors ${
                isOnAdminPage
                  ? 'astryx-badge-success'
                  : 'astryx-badge-danger'
              }`}
              title={isOnAdminPage ? 'Повернутися на головний екран' : 'Перейти в адмін-панель'}
            >
              {isOnAdminPage ? (
                <>
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Головна</span>
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Admin</span>
                </>
              )}
            </Link>
          )}

          {/* Mobile Pricing Link — removed from cramped top bar and moved into clean Mobile Drawer */}
          {/* Theme Toggle (Astryx Light / Dark) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            title={theme === 'light' ? 'Dark mode' : 'Light mode'}
            className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {/* Language Switcher */}
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>

          {/* Mobile Drawer Trigger (More options, Search & Language) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className={`md:hidden h-9 w-9 rounded-full border flex items-center justify-center transition-colors ${
              mobileMenuOpen
                ? 'border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)]'
                : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
            }`}
            title={mobileLabels.menu}
            aria-label={mobileLabels.menu}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          {/* User Auth / Account Pill */}
          {user ? (
            <button
              onClick={openAccountModal}
              className="astryx-btn-secondary h-9 px-3 text-xs shrink-0 max-w-[190px]"
            >
              {isPro ? (
                <Crown className="w-3.5 h-3.5 text-[var(--color-brand)] shrink-0" />
              ) : (
                <User className="w-3.5 h-3.5 text-[var(--color-text-secondary)] shrink-0" />
              )}
              <span className="hidden md:inline max-w-[96px] truncate">{user.email}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0 ${
                  isEnterprise
                    ? 'astryx-badge-brand'
                    : isPro
                    ? 'astryx-badge-success'
                    : 'bg-[var(--color-background-muted)] text-[var(--color-text-secondary)]'
                }`}
              >
                {user.plan}
              </span>
            </button>
          ) : (
            <button
              onClick={() => openAuthModal('login')}
              className="astryx-btn-primary h-9 px-3.5 sm:px-4 text-xs"
            >
              <span>{t.nav.signIn}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Mobile Quick-Nav Strip (< 768px) — primary sections stay 1-tap visible */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden border-t border-[var(--color-border)]/70 bg-[var(--color-background-body)]/95 px-3 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar"
      >
        <Link
          href="/"
          className={`shrink-0 px-3 py-1 rounded-full text-xs transition-colors ${
            pathname === '/'
              ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] font-medium'
          }`}
        >
          {mobileLabels.create}
        </Link>
        <Link
          href="/request"
          className={`shrink-0 px-3 py-1 rounded-full text-xs transition-colors ${
            pathname === '/request'
              ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] font-medium'
          }`}
        >
          {mobileLabels.requestShort}
        </Link>
        <Link
          href="/pricing"
          className={`shrink-0 px-3 py-1 rounded-full text-xs transition-colors ${
            pathname === '/pricing'
              ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] font-medium'
          }`}
        >
          {t.nav.pricing}
        </Link>
        <button
          type="button"
          onClick={openSecurityArch}
          className="shrink-0 px-3 py-1 rounded-full text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
        >
          {mobileLabels.securityShort}
        </button>
        {isAdmin && (
          <Link
            href="/security"
            className={`shrink-0 px-3 py-1 rounded-full text-xs transition-colors ${
              isOnAdminPage
                ? 'astryx-badge-success font-semibold'
                : 'astryx-badge-danger font-semibold'
            }`}
          >
            SOC Admin
          </Link>
        )}
      </nav>

      {/* Clean Mobile Dropdown Menu (< 768px) with click-outside backdrop */}
      {mobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden fixed inset-0 top-[96px] z-30 bg-black/25 backdrop-blur-[1px]"
          />
          <div className="md:hidden relative z-40 border-t border-[var(--color-border)] bg-[var(--color-background-surface)] px-4 py-3 space-y-1.5 shadow-lg">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm transition-colors ${
                pathname === '/'
                  ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
                  : 'font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
              }`}
            >
              <Flame className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{mobileLabels.create}</span>
            </Link>
            <Link
              href="/request"
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm transition-colors ${
                pathname === '/request'
                  ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
                  : 'font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
              }`}
            >
              <Send className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{mobileLabels.requestFull}</span>
            </Link>
            <Link
              href="/pricing"
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm transition-colors ${
                pathname === '/pricing'
                  ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-primary)] font-semibold'
                  : 'font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
              }`}
            >
              <CreditCard className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{t.nav.pricing}</span>
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                openSecurityArch();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] text-left"
            >
              <ShieldCheck className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{t.nav.cipherBadge}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                toggleCommandPalette();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] text-left"
            >
              <Search className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{t.nav.commandPaletteBtn}</span>
            </button>
            {isAdmin && (
              <Link
                href="/security"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-[10px] text-sm font-semibold text-[var(--color-error-text)] hover:bg-[var(--color-overlay-hover)]"
              >
                <Shield className="w-4 h-4" />
                <span>{lang === 'uk' ? 'SOC Адмін-панель (/security)' : 'SOC Admin Console (/security)'}</span>
              </Link>
            )}
            <div className="pt-2.5 mt-1 border-t border-[var(--color-border)] sm:hidden flex items-center justify-between gap-3 px-1">
              <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                {mobileLabels.language}
              </span>
              <LanguageSwitcher />
            </div>
          </div>
        </>
      )}
    </header>
  );
}

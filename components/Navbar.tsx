'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Flame, Zap, User, LogIn, Crown, ShieldCheck, Terminal } from 'lucide-react';
import LanguageSwitcher from './LanguageSwitcher';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { useModals } from '@/context/ModalContext';

export default function Navbar() {
  const pathname = usePathname();
  const { t } = useLanguage();
  const { user, isPro, openAuthModal, openAccountModal } = useAuth();
  const { toggleCommandPalette, openSecurityArch } = useModals();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-zinc-800/80 bg-[#09090b]/85 backdrop-blur-xl transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2">
        {/* Brand Logo - Linear Aesthetic */}
        <Link 
          href="/" 
          className="flex items-center gap-2.5 group transition-transform duration-150 active:scale-95 shrink-0"
        >
          <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 group-hover:border-zinc-700 flex items-center justify-center transition-colors">
            <Flame className="w-4 h-4 text-orange-400 group-hover:text-orange-300 transition-colors" />
          </div>
          <div className="flex items-center gap-1.5 font-mono">
            <span className="font-bold text-sm tracking-tight text-white">
              BurnNote
            </span>
            <span className="text-[10px] text-zinc-500 font-mono hidden sm:inline">
              / zk-v2
            </span>
          </div>
        </Link>

        {/* Center: Command Palette Pill */}
        <button
          type="button"
          onClick={toggleCommandPalette}
          className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800/80 hover:border-zinc-700 text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-all shadow-inner group"
          title="Command Palette (Cmd+K / Ctrl+K)"
        >
          <Terminal className="w-3.5 h-3.5 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
          <span className="text-zinc-400 group-hover:text-zinc-200">{t.nav.commandPaletteBtn}</span>
          <kbd className="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-400 group-hover:border-zinc-700 font-sans">
            ⌘K
          </kbd>
        </button>

        {/* Right Navigation */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Architecture / Zero-Knowledge Pill */}
          <button
            type="button"
            onClick={openSecurityArch}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-[11px] font-mono text-zinc-400 hover:text-zinc-200 transition-colors"
            title="View Security Architecture"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>{t.nav.cipherBadge}</span>
          </button>

          {/* Pricing Link */}
          <Link
            href="/pricing"
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
              pathname === '/pricing'
                ? 'bg-zinc-800 text-white border border-zinc-700 font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{t.nav.pricing}</span>
          </Link>

          {/* User Auth / Account Badge */}
          {user ? (
            <button
              onClick={openAccountModal}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
                isPro
                  ? 'bg-amber-950/30 border border-amber-500/30 text-amber-300 hover:bg-amber-950/50'
                  : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              {isPro ? (
                <Crown className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <User className="w-3.5 h-3.5 text-zinc-400" />
              )}
              <span className="hidden md:inline max-w-[100px] truncate">{user.email}</span>
              <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${isPro ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-800 text-zinc-400'}`}>
                {user.plan}
              </span>
            </button>
          ) : (
            <button
              onClick={() => openAuthModal('login')}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-200 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5 text-zinc-400" />
              <span className="hidden sm:inline">{t.nav.signIn}</span>
            </button>
          )}

          {/* Mobile Command Palette trigger */}
          <button
            type="button"
            onClick={toggleCommandPalette}
            className="md:hidden p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
            title="Command Palette"
          >
            <Terminal className="w-4 h-4" />
          </button>

          {/* Language Switcher */}
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}

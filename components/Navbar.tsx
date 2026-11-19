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
  const { user, isPro, isEnterprise, openAuthModal, openAccountModal } = useAuth();
  const { toggleCommandPalette, openSecurityArch } = useModals();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/10 bg-[#090A0F]/80 backdrop-blur-md transition-all">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2">
        {/* Brand Logo - Astrix Cyber-Security */}
        <Link
          href="/"
          className="flex items-center gap-2.5 group transition-transform duration-150 active:scale-95 shrink-0"
        >
          <div className="w-7 h-7 rounded-lg bg-[#0D0E15] border border-white/10 group-hover:border-[#00FF87]/50 flex items-center justify-center transition-all shadow-[0_0_12px_rgba(0,255,135,0.08)] group-hover:shadow-[0_0_16px_rgba(0,255,135,0.25)]">
            <Flame className="w-4 h-4 text-[#FF2E54] group-hover:text-[#00FF87] transition-colors" />
          </div>
          <div className="flex items-center gap-1.5 font-mono">
            <span className="font-bold text-sm tracking-tight text-white">
              BurnNote
            </span>
            <span className="text-[10px] text-[#00F0FF]/80 font-mono hidden sm:inline px-1.5 py-0.5 rounded bg-[#00F0FF]/10 border border-[#00F0FF]/20">
              zk-v3
            </span>
          </div>
        </Link>

        {/* Center: Command Palette Pill */}
        <button
          type="button"
          onClick={toggleCommandPalette}
          className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0D0E15]/80 hover:bg-[#0D0E15] border border-white/10 hover:border-[#00F0FF]/40 text-xs font-mono text-zinc-400 hover:text-zinc-100 transition-all group"
          title="Command Palette (Cmd+K / Ctrl+K)"
        >
          <Terminal className="w-3.5 h-3.5 text-zinc-500 group-hover:text-[#00FF87] transition-colors" />
          <span className="text-zinc-400 group-hover:text-zinc-200">{t.nav.commandPaletteBtn}</span>
          <kbd className="px-1.5 py-0.5 rounded bg-[#090A0F] border border-white/10 text-[10px] text-[#00F0FF]/80 font-sans">
            ⌘K
          </kbd>
        </button>

        {/* Right Navigation */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Architecture / Zero-Knowledge Pill */}
          <button
            type="button"
            onClick={openSecurityArch}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0D0E15] hover:bg-[#0D0E15]/90 border border-[#00FF87]/25 hover:border-[#00FF87]/50 text-[11px] font-mono text-[#00FF87] transition-colors"
            title="View Security Architecture"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#00FF87]" />
            <span>{t.nav.cipherBadge}</span>
          </button>

          {/* Pricing Link */}
          <Link
            href="/pricing"
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono transition-all ${
              pathname === '/pricing'
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/40 font-semibold'
                : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-[#00F0FF]" />
            <span className="hidden sm:inline">{t.nav.pricing}</span>
          </Link>

          {/* User Auth / Account Badge */}
          {user ? (
            <button
              onClick={openAccountModal}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono font-medium transition-all ${
                isEnterprise
                  ? 'bg-[#00F0FF]/10 border border-[#00F0FF]/35 text-[#00F0FF] hover:bg-[#00F0FF]/15'
                  : isPro
                  ? 'bg-[#00FF87]/10 border border-[#00FF87]/35 text-[#00FF87] hover:bg-[#00FF87]/15'
                  : 'bg-[#0D0E15] border border-white/10 text-zinc-300 hover:border-white/20'
              }`}
            >
              {isPro ? (
                <Crown className="w-3.5 h-3.5" />
              ) : (
                <User className="w-3.5 h-3.5 text-zinc-400" />
              )}
              <span className="hidden md:inline max-w-[100px] truncate">{user.email}</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                  isEnterprise
                    ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                    : isPro
                    ? 'bg-[#00FF87]/20 text-[#00FF87]'
                    : 'bg-white/10 text-zinc-300'
                }`}
              >
                {user.plan}
              </span>
            </button>
          ) : (
            <button
              onClick={() => openAuthModal('login')}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#0D0E15] hover:bg-white/5 border border-white/10 hover:border-[#00FF87]/40 text-xs font-mono text-zinc-200 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5 text-[#00FF87]" />
              <span className="hidden sm:inline">{t.nav.signIn}</span>
            </button>
          )}

          {/* Mobile Command Palette trigger */}
          <button
            type="button"
            onClick={toggleCommandPalette}
            className="md:hidden p-1.5 rounded-lg bg-[#0D0E15] border border-white/10 text-zinc-400 hover:text-[#00FF87]"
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

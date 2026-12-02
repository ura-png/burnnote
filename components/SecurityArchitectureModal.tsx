'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldCheck, ShieldAlert, Key, Lock, Database, Flame, ServerOff, Cpu, ArrowUpRight } from 'lucide-react';
import { useModals } from '@/context/ModalContext';
import { useLanguage } from '@/context/LanguageContext';
import { verifyWebCryptoIntegrity } from '@/lib/security-and-crypto';

export default function SecurityArchitectureModal() {
  const { isSecurityArchOpen, closeSecurityArch } = useModals();
  const { t, lang } = useLanguage();
  const [selfTestState, setSelfTestState] = useState<'checking' | 'verified' | 'failed'>('checking');
  const [selfTestReason, setSelfTestReason] = useState<string | null>(null);

  useEffect(() => {
    if (!isSecurityArchOpen) return;
    let active = true;
    setSelfTestState('checking');
    setSelfTestReason(null);
    verifyWebCryptoIntegrity(true).then((res) => {
      if (!active) return;
      if (res.intact) {
        setSelfTestState('verified');
      } else {
        setSelfTestState('failed');
        setSelfTestReason(res.reason || null);
      }
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSecurityArch();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSecurityArchOpen, closeSecurityArch]);

  if (!isSecurityArchOpen) return null;

  return (
    <AnimatePresence>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSecurityArch();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-overlay)] backdrop-blur-[2px]"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.16 }}
          className="relative w-full max-w-3xl astryx-popover p-5 sm:p-8 max-h-[90dvh] overflow-y-auto overscroll-contain space-y-5 sm:space-y-6"
        >
          <button
            onClick={closeSecurityArch}
            aria-label="Close"
            className="absolute top-5 right-5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 astryx-badge-success px-2.5 py-0.5 rounded-full text-xs font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t.securityArch.badge}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {t.securityArch.title}
            </h2>
            <p className="text-sm text-[var(--color-text-secondary)]">{t.securityArch.subtitle}</p>
          </div>

          {/* Live Browser Anti-Tamper & v4 Cryptographic Self-Test */}
          <div
            className={`p-3.5 rounded-[var(--radius-element)] border text-xs flex items-start gap-3 ${
              selfTestState === 'failed'
                ? 'astryx-badge-danger'
                : selfTestState === 'verified'
                ? 'astryx-badge-success'
                : 'astryx-panel'
            }`}
          >
            {selfTestState === 'failed' ? (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <Cpu className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 flex-1 min-w-0">
              <div className="font-semibold flex flex-wrap items-center justify-between gap-2">
                <span>
                  {selfTestState === 'checking'
                    ? lang === 'uk'
                      ? 'Виконується криптографічна самоперевірка браузера...'
                      : 'Running live WebCrypto anti-tamper self-test...'
                    : selfTestState === 'verified'
                    ? lang === 'uk'
                      ? 'Жива перевірка середовища пройдена (v4 Anti-Tamper Verified)'
                      : 'Live Runtime Integrity Verified (v4 Anti-Tamper)'
                    : lang === 'uk'
                    ? 'Увага! Виявлено втручання в середовище браузера'
                    : 'Warning: Browser runtime tampering detected'}
                </span>
                <span className="font-mono text-[10px] uppercase opacity-80">
                  {selfTestState === 'verified' ? 'PASS · [native code]' : selfTestState.toUpperCase()}
                </span>
              </div>
              <p className="opacity-90 leading-relaxed font-mono text-[11px]">
                {selfTestState === 'failed' && selfTestReason
                  ? selfTestReason
                  : 'AES-256-GCM v4 + AAD · Length-Hiding Padding (512B+) · PBKDF2-600k · IP-Bound Shield Gate Ticket · Prototype & Frame Guard'}
              </p>
            </div>
          </div>

          {/* Pipeline Overview */}
          <div className="astryx-panel p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-[12px] bg-[var(--color-background-surface)] border border-[var(--color-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[var(--color-text-primary)]">
                  <Key className="w-4 h-4" />
                  <span className="text-[10px] font-mono text-[var(--color-text-tertiary)]">01</span>
                </div>
                <div className="font-semibold text-[var(--color-text-primary)]">
                  {t.securityArch.diagramBrowser}
                </div>
                <div className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                  {lang === 'uk'
                    ? 'AES-256-GCM у браузері'
                    : lang === 'pl'
                    ? 'AES-256-GCM w przeglądarce'
                    : lang === 'de'
                    ? 'AES-256-GCM im Browser'
                    : 'AES-256-GCM in browser'}
                </div>
              </div>

              <div className="p-3.5 rounded-[12px] bg-[var(--color-background-surface)] border border-[var(--color-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[var(--color-text-primary)]">
                  <Lock className="w-4 h-4" />
                  <span className="text-[10px] font-mono text-[var(--color-text-tertiary)]">02</span>
                </div>
                <div className="font-semibold text-[var(--color-text-primary)]">
                  {lang === 'uk'
                    ? 'Ізоляція ключів'
                    : lang === 'pl'
                    ? 'Izolacja kluczy'
                    : lang === 'de'
                    ? 'Schlüssel-Isolation'
                    : 'Key isolation'}
                </div>
                <div className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                  {lang === 'uk'
                    ? 'Поза межами сервера'
                    : lang === 'pl'
                    ? 'Poza zasięgiem serwera'
                    : lang === 'de'
                    ? 'Kein Serverzugriff'
                    : 'Never sent to server'}
                </div>
              </div>

              <div className="p-3.5 rounded-[12px] bg-[var(--color-background-surface)] border border-[var(--color-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[var(--color-text-primary)]">
                  <Database className="w-4 h-4" />
                  <span className="text-[10px] font-mono text-[var(--color-text-tertiary)]">03</span>
                </div>
                <div className="font-semibold text-[var(--color-text-primary)]">
                  {t.securityArch.diagramServer}
                </div>
                <div className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                  {lang === 'uk'
                    ? 'Закритий контейнер'
                    : lang === 'pl'
                    ? 'Zaszyfrowany kontener'
                    : lang === 'de'
                    ? 'Verschlüsselter Tresor'
                    : 'Sealed container only'}
                </div>
              </div>

              <div className="p-3.5 rounded-[12px] bg-[var(--color-background-surface)] border border-[var(--color-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[var(--color-error)]">
                  <Flame className="w-4 h-4" />
                  <span className="text-[10px] font-mono text-[var(--color-text-tertiary)]">04</span>
                </div>
                <div className="font-semibold text-[var(--color-text-primary)]">
                  {t.securityArch.diagramDestroy}
                </div>
                <div className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                  {lang === 'uk'
                    ? 'Миттєво після читання'
                    : lang === 'pl'
                    ? 'Natychmiast po odczycie'
                    : lang === 'de'
                    ? 'Sofort nach dem Lesen'
                    : 'Deleted on read'}
                </div>
              </div>
            </div>
          </div>

          {/* 4 Detailed Flow Steps */}
          <div className="space-y-3 text-xs">
            {[
              { n: '1', title: t.securityArch.step1Title, desc: t.securityArch.step1Desc },
              { n: '2', title: t.securityArch.step2Title, desc: t.securityArch.step2Desc },
              { n: '3', title: t.securityArch.step3Title, desc: t.securityArch.step3Desc },
              { n: '4', title: t.securityArch.step4Title, desc: t.securityArch.step4Desc },
            ].map((step) => (
              <div key={step.n} className="astryx-panel p-4 space-y-1">
                <div className="font-semibold text-sm text-[var(--color-text-primary)] flex items-center gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] flex items-center justify-center text-[10px] font-mono font-semibold">
                    {step.n}
                  </span>
                  <span>{step.title}</span>
                </div>
                <p className="text-[var(--color-text-secondary)] leading-relaxed pl-7">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Zero-Knowledge Guarantee Note */}
          <div className="astryx-panel p-4 text-xs space-y-1.5">
            <div className="font-semibold text-sm text-[var(--color-text-primary)] flex items-center gap-2">
              <ServerOff className="w-4 h-4 text-[var(--color-success)]" />
              <span>
                {lang === 'uk'
                  ? 'Гарантія повної приватності (Zero-Knowledge)'
                  : lang === 'pl'
                  ? 'Gwarancja pełnej prywatności (Zero-Knowledge)'
                  : lang === 'de'
                  ? 'Garantie vollständiger Privatsphäre (Zero-Knowledge)'
                  : 'Complete Zero-Knowledge Privacy Guarantee'}
              </span>
            </div>
            <p className="text-[var(--color-text-secondary)] leading-relaxed">
              {lang === 'uk'
                ? 'Ми не маємо технічної можливості прочитати, розшифрувати чи відновити ваші нотатки або файли. Доступ до вмісту має лише людина, якій ви особисто передали секретне посилання.'
                : lang === 'pl'
                ? 'Nie mamy technicznej możliwości odczytania, odszyfrowania ani przywrócenia Twoich notatek lub plików. Dostęp do treści ma wyłącznie osoba, której przekażesz tajny link.'
                : lang === 'de'
                ? 'Wir haben technisch keine Möglichkeit, Ihre Notizen oder Dateien zu lesen, zu entschlüsseln oder wiederherzustellen. Nur die Person, der Sie den geheimen Link senden, kann auf den Inhalt zugreifen.'
                : 'We have no technical ability to read, decrypt, or recover your notes or files. Only the person with whom you share the secret link can access the contents.'}
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/trust#sandbox"
              onClick={closeSecurityArch}
              className="astryx-btn-secondary h-9 px-4 text-xs"
            >
              <span>
                {lang === 'uk'
                  ? 'Перевірити у живій пісочниці (/trust)'
                  : lang === 'pl'
                  ? 'Przetestuj w piaskownicy (/trust)'
                  : lang === 'de'
                  ? 'In der Live-Sandbox prüfen (/trust)'
                  : 'Verify live in sandbox (/trust)'}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <button onClick={closeSecurityArch} className="astryx-btn-primary h-9 px-5 text-xs">
              {t.securityArch.closeBtn}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

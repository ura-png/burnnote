'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Copy,
  Check,
  RefreshCw,
  Flame,
  ShieldCheck,
  ArrowRight,
  Timer,
  Layers,
  Lock,
  ChevronDown,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { evaluatePasswordStrength } from '@/lib/security-and-crypto';

export const PREFILL_DRAFT_STORAGE_KEY = 'burnnote_prefill_draft';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}|;:,.?';
const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I']);

function generateCustomPassword(opts: {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}): string {
  const filter = (s: string) =>
    opts.excludeAmbiguous
      ? s
          .split('')
          .filter((ch) => !AMBIGUOUS.has(ch))
          .join('')
      : s;

  const pools: string[] = [];
  if (opts.upper) pools.push(filter(UPPER));
  if (opts.lower) pools.push(filter(LOWER));
  if (opts.digits) pools.push(filter(DIGITS));
  if (opts.symbols) pools.push(filter(SYMBOLS));
  if (pools.length === 0) pools.push(filter(LOWER) + filter(DIGITS));

  const all = pools.join('');
  const chars: string[] = [];

  const secureRandomIndex = (max: number): number => {
    const limit = Math.floor(0xffffffff / max) * max;
    const buf = new Uint32Array(1);
    while (true) {
      window.crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % max;
    }
  };

  for (const pool of pools) {
    if (chars.length < opts.length && pool.length > 0) {
      chars.push(pool[secureRandomIndex(pool.length)]);
    }
  }
  while (chars.length < opts.length) {
    chars.push(all[secureRandomIndex(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export default function PasswordGeneratorClient() {
  const router = useRouter();
  const { lang } = useLanguage();

  const [length, setLength] = useState(24);
  const [useUpper, setUseUpper] = useState(true);
  const [useLower, setUseLower] = useState(true);
  const [useDigits, setUseDigits] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

  const [password, setPassword] = useState('');
  const [batch, setBatch] = useState<string[]>([]);
  const [showBatch, setShowBatch] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedBatchIdx, setCopiedBatchIdx] = useState<number | null>(null);
  const [autoClearLeft, setAutoClearLeft] = useState<number | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const c = {
    uk: {
      eyebrow: 'Безкоштовний інструмент · 100% локально на WebCrypto',
      title: 'Генератор криптостійких паролів онлайн',
      subtitle:
        'Генерується виключно у вашому браузері через криптографічний генератор CSPRNG (crypto.getRandomValues) — жоден байт не відправляється на сервер. Потрібно передати пароль колезі чи клієнту? Зашифруйте його в BurnNote в 1 клік.',
      lengthLabel: 'Довжина пароля',
      charsUnit: 'символів',
      upper: 'Великі (A–Z)',
      lower: 'Малі (a–z)',
      digits: 'Цифри (0–9)',
      symbols: 'Спецсимволи (!@#$)',
      noAmbiguous: 'Без схожих символів (0, O, l, 1, I)',
      copyBtn: 'Копіювати пароль',
      copiedBtn: 'Скопійовано!',
      regenBtn: 'Новий пароль',
      sendBurnBtn: 'Надіслати через BurnNote (згорить після 1 читання)',
      batchToggle: 'Згенерувати одразу 5 паролів',
      hideBatch: 'Сховати пакет',
      entropyLabel: 'Ентропія:',
      strengthWeak: 'Слабкий',
      strengthFair: 'Середній',
      strengthStrong: 'Надійний',
      strengthExcellent: 'Максимальна криптостійкість',
      clearingIn: 'Авто-очищення буфера через',
      whyTitle: 'Чому не варто кидати згенерований пароль у Telegram або Slack?',
      whyDesc:
        'Навіть 32-символьний пароль втрачає сенс, якщо він роками лежить в історії месенджера, пуш-сповіщеннях чи поштових бекапах. Кнопка вище локально переносить пароль у редактор BurnNote (через тимчасовий sessionStorage, без URL-параметрів) — ви отримаєте одноразове зашифроване посилання, яке знищиться назавжди після 1 прочитання.',
      verifyLink: 'Перевірити як працює шифрування (/trust)',
      faqTitle: 'Часті запитання',
      faqs: [
        {
          q: 'Чи бачить сервер BurnNote паролі, які я тут генерую?',
          a: 'Ні. Генерація працює повністю локально у вашому браузері через нативний Web Crypto API (window.crypto.getRandomValues). Можете навіть вимкнути Wi-Fi — генератор працюватиме так само.',
        },
        {
          q: 'Чим цей генератор кращий за звичайний Math.random()?',
          a: 'Math.random() не є криптографічно стійким і може бути передбаченим. Ми використовуємо CSPRNG ОС (crypto.getRandomValues) із rejection sampling без зміщення (modulo bias).',
        },
        {
          q: 'Якої довжини пароль вважається надійним у 2026 році?',
          a: 'Для звичайних сервісів — від 16 символів (понад 90 біт ентропії). Для серверів, БД, API-ключів та криптогаманців рекомендуємо 24–32 символи (140–200+ біт).',
        },
      ],
    },
    en: {
      eyebrow: 'Free Utility · 100% Client-Side WebCrypto CSPRNG',
      title: 'Cryptographically Strong Password Generator',
      subtitle:
        'Generated strictly inside your browser using native WebCrypto CSPRNG (crypto.getRandomValues) — zero bytes ever touch our servers. Need to share the password safely? Send it as a one-time self-destructing BurnNote in 1 click.',
      lengthLabel: 'Password length',
      charsUnit: 'chars',
      upper: 'Uppercase (A–Z)',
      lower: 'Lowercase (a–z)',
      digits: 'Numbers (0–9)',
      symbols: 'Symbols (!@#$)',
      noAmbiguous: 'Exclude ambiguous chars (0, O, l, 1, I)',
      copyBtn: 'Copy password',
      copiedBtn: 'Copied!',
      regenBtn: 'Regenerate',
      sendBurnBtn: 'Send via BurnNote (self-destructs after 1 read)',
      batchToggle: 'Generate 5 passwords at once',
      hideBatch: 'Hide batch',
      entropyLabel: 'Entropy:',
      strengthWeak: 'Weak',
      strengthFair: 'Fair',
      strengthStrong: 'Strong',
      strengthExcellent: 'Cryptographic grade',
      clearingIn: 'Auto-clearing clipboard in',
      whyTitle: 'Why you should never paste a fresh password into Slack or Email',
      whyDesc:
        'Even a 32-character password is compromised the moment it sits forever in cloud chat history, notifications, or email backups. Clicking the button above transfers the password locally via ephemeral sessionStorage (never in URL params) into BurnNote so it burns forever after 1 view.',
      verifyLink: 'Verify our zero-knowledge math (/trust)',
      faqTitle: 'Frequently Asked Questions',
      faqs: [
        {
          q: 'Does BurnNote ever see or log passwords generated here?',
          a: 'No. Generation runs 100% locally in your browser using window.crypto.getRandomValues(). You can even disconnect Wi-Fi and generate passwords offline.',
        },
        {
          q: 'How is this different from Math.random() generators?',
          a: 'Math.random() is predictable and unsuitable for security. BurnNote uses OS-backed CSPRNG entropy with unbiased rejection sampling.',
        },
        {
          q: 'How long should a strong password be?',
          a: 'Use at least 16 characters (~95+ bits of entropy) for everyday accounts, and 24–32 characters (140–200+ bits) for production databases, SSH, and admin keys.',
        },
      ],
    },
    pl: {
      eyebrow: 'Darmowe narzędzie · 100% lokalnie przez WebCrypto',
      title: 'Generator silnych haseł online',
      subtitle:
        'Generowane wyłącznie w Twojej przeglądarce (crypto.getRandomValues) — 0 bajtów na serwer. Wyślij hasło bezpiecznie przez BurnNote jednym kliknięciem.',
      lengthLabel: 'Długość hasła',
      charsUnit: 'znaków',
      upper: 'Wielkie litery (A–Z)',
      lower: 'Małe litery (a–z)',
      digits: 'Cyfry (0–9)',
      symbols: 'Symbole (!@#$)',
      noAmbiguous: 'Bez mylących znaków (0, O, l, 1, I)',
      copyBtn: 'Kopiuj hasło',
      copiedBtn: 'Skopiowano!',
      regenBtn: 'Nowe hasło',
      sendBurnBtn: 'Wyślij przez BurnNote (zniknie po 1 odczycie)',
      batchToggle: 'Wygeneruj 5 haseł naraz',
      hideBatch: 'Ukryj listę',
      entropyLabel: 'Entropia:',
      strengthWeak: 'Słabe',
      strengthFair: 'Średnie',
      strengthStrong: 'Silne',
      strengthExcellent: 'Maksymalna odporność',
      clearingIn: 'Czyszczenie schowka za',
      whyTitle: 'Nie wysyłaj nowego hasła w Slacku ani e-mailu',
      whyDesc:
        'Jedno kliknięcie przenosi hasło lokalnie (przez sessionStorage) do BurnNote, aby odbiorca otworzył je raz i link zniknął na zawsze.',
      verifyLink: 'Zweryfikuj szyfrowanie (/trust)',
      faqTitle: 'Najczęstsze pytania',
      faqs: [
        {
          q: 'Czy serwer BurnNote widzi wygenerowane hasła?',
          a: 'Nie. Wszystko działa lokalnie w przeglądarce przez Web Crypto API (działa nawet bez internetu).',
        },
        {
          q: 'Jaka długość hasła jest zalecana?',
          a: 'Minimum 16 znaków do codziennych kont oraz 24–32 znaki do serwerów, baz danych i kluczy API.',
        },
      ],
    },
    de: {
      eyebrow: 'Kostenloses Tool · 100% lokal per WebCrypto',
      title: 'Kryptografisch sicherer Passwort-Generator',
      subtitle:
        'Direkt in Ihrem Browser via CSPRNG (crypto.getRandomValues) erzeugt — 0 Bytes an den Server. Senden Sie das Passwort mit 1 Klick als selbstzerstörende BurnNote.',
      lengthLabel: 'Passwortlänge',
      charsUnit: 'Zeichen',
      upper: 'Großbuchstaben (A–Z)',
      lower: 'Kleinbuchstaben (a–z)',
      digits: 'Ziffern (0–9)',
      symbols: 'Sonderzeichen (!@#$)',
      noAmbiguous: 'Verwechselbare Zeichen ausschließen (0, O, l, 1, I)',
      copyBtn: 'Passwort kopieren',
      copiedBtn: 'Kopiert!',
      regenBtn: 'Neu generieren',
      sendBurnBtn: 'Per BurnNote senden (löscht sich nach 1 Aufruf)',
      batchToggle: '5 Passwörter gleichzeitig erzeugen',
      hideBatch: 'Liste ausblenden',
      entropyLabel: 'Entropie:',
      strengthWeak: 'Schwach',
      strengthFair: 'Mittel',
      strengthStrong: 'Stark',
      strengthExcellent: 'Kryptografisch stark',
      clearingIn: 'Zwischenablage wird geleert in',
      whyTitle: 'Teilen Sie neue Passwörter niemals im Klartext per Chat oder E-Mail',
      whyDesc:
        'Mit einem Klick wird das Passwort lokal via sessionStorage an BurnNote übergeben und nach einmaligem Lesen dauerhaft gelöscht.',
      verifyLink: 'Zero-Knowledge live prüfen (/trust)',
      faqTitle: 'Häufige Fragen',
      faqs: [
        {
          q: 'Sieht der BurnNote-Server meine generierten Passwörter?',
          a: 'Nein. Die Erzeugung läuft 100% lokal über window.crypto.getRandomValues() — sogar komplett offline.',
        },
        {
          q: 'Wie lang sollte ein sicheres Passwort sein?',
          a: 'Mindestens 16 Zeichen für normale Konten und 24–32 Zeichen für Datenbanken, Server und API-Schlüssel.',
        },
      ],
    },
  }[lang];

  const regenerate = useCallback(() => {
    if (typeof window === 'undefined' || !window.crypto?.getRandomValues) return;
    const opts = {
      length,
      upper: useUpper,
      lower: useLower,
      digits: useDigits,
      symbols: useSymbols,
      excludeAmbiguous,
    };
    setPassword(generateCustomPassword(opts));
    setBatch(Array.from({ length: 5 }, () => generateCustomPassword(opts)));
    setCopied(false);
    setCopiedBatchIdx(null);
  }, [length, useUpper, useLower, useDigits, useSymbols, excludeAmbiguous]);

  useEffect(() => {
    regenerate();
  }, [regenerate]);

  useEffect(() => {
    if (autoClearLeft === null) return;
    if (autoClearLeft <= 0) {
      navigator.clipboard?.writeText('').catch(() => {});
      setAutoClearLeft(null);
      return;
    }
    const timer = setTimeout(() => setAutoClearLeft((v) => (v !== null ? v - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [autoClearLeft]);

  const strength = password ? evaluatePasswordStrength(password) : null;
  const strengthLabel = !strength
    ? ''
    : strength.level === 'weak'
    ? c.strengthWeak
    : strength.level === 'fair'
    ? c.strengthFair
    : strength.level === 'strong'
    ? c.strengthStrong
    : c.strengthExcellent;

  const handleCopy = async (val: string, batchIdx?: number) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      if (typeof batchIdx === 'number') {
        setCopiedBatchIdx(batchIdx);
        setTimeout(() => setCopiedBatchIdx(null), 1800);
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }
      setAutoClearLeft(30);
    } catch {}
  };

  const handleSendViaBurnNote = () => {
    if (!password) return;
    try {
      sessionStorage.setItem(PREFILL_DRAFT_STORAGE_KEY, password);
    } catch {}
    router.push('/');
  };

  return (
    <div className="max-w-4xl mx-auto space-y-10 sm:space-y-12 pb-8">
      {/* Header */}
      <section className="space-y-3 pt-1">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] shrink-0" />
          <span>{c.eyebrow}</span>
        </div>
        <h1 className="text-2xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15]">
          {c.title}
        </h1>
        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
          {c.subtitle}
        </p>
      </section>

      {/* Main Generator Workbench */}
      <section className="astryx-surface p-5 sm:p-7 space-y-6">
        {/* Output Box */}
        <div className="space-y-3">
          <div className="p-4 rounded-[var(--radius-element)] bg-[var(--color-background-code)] border border-[var(--color-border-emphasized)] font-mono text-base sm:text-xl text-[var(--color-text-primary)] break-all select-all leading-relaxed no-print-secret">
            {password || '••••••••••••••••••••••••'}
          </div>

          {/* Strength Bar */}
          {strength && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1.5 h-1.5">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-full transition-colors"
                    style={{
                      backgroundColor:
                        idx <= strength.score
                          ? strength.level === 'weak'
                            ? 'var(--color-error)'
                            : strength.level === 'fair'
                            ? 'var(--color-warning)'
                            : 'var(--color-success)'
                          : 'var(--color-background-muted)',
                    }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-[var(--color-text-primary)] font-semibold">
                  {strengthLabel}
                </span>
                <span className="text-[var(--color-text-tertiary)]">
                  {c.entropyLabel} ~{strength.entropyBits} bits
                </span>
              </div>
            </div>
          )}

          {/* Primary Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => handleCopy(password)}
              className={`h-11 px-5 text-sm ${
                copied
                  ? 'rounded-[var(--radius-element)] bg-[var(--color-success)] text-white font-semibold inline-flex items-center justify-center gap-2'
                  : 'astryx-btn-primary'
              }`}
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? c.copiedBtn : c.copyBtn}</span>
            </button>

            <button
              type="button"
              onClick={regenerate}
              className="astryx-btn-secondary h-11 px-5 text-sm"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{c.regenBtn}</span>
            </button>
          </div>

          {/* Killer 1-Click BurnNote Conversion CTA */}
          <button
            type="button"
            onClick={handleSendViaBurnNote}
            className="w-full h-11 px-5 rounded-[var(--radius-element)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-subtle)] hover:bg-[var(--color-overlay-hover)] text-[var(--color-text-primary)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Flame className="w-4 h-4 text-[var(--color-error)] shrink-0" />
            <span>{c.sendBurnBtn}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>

          {autoClearLeft !== null && (
            <div className="px-3 py-2 rounded-[var(--radius-inner)] astryx-badge-brand text-xs font-mono flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5" />
                {c.clearingIn} {autoClearLeft}s
              </span>
            </div>
          )}
        </div>

        {/* Length Slider & Character Sets */}
        <div className="pt-5 border-t border-[var(--color-border)] space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pw-length" className="font-semibold text-[var(--color-text-primary)]">
                {c.lengthLabel}
              </label>
              <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                {length} {c.charsUnit}
              </span>
            </div>
            <input
              id="pw-length"
              type="range"
              min={8}
              max={64}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="w-full accent-[var(--color-accent)] cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
            {[
              { label: c.upper, checked: useUpper, set: setUseUpper },
              { label: c.lower, checked: useLower, set: setUseLower },
              { label: c.digits, checked: useDigits, set: setUseDigits },
              { label: c.symbols, checked: useSymbols, set: setUseSymbols },
              { label: c.noAmbiguous, checked: excludeAmbiguous, set: setExcludeAmbiguous },
            ].map((opt, idx) => (
              <label
                key={idx}
                className="astryx-panel p-3 flex items-center gap-2.5 cursor-pointer select-none"
              >
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.set(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[var(--color-accent)]"
                />
                <span className="text-[var(--color-text-primary)] font-medium">{opt.label}</span>
              </label>
            ))}
          </div>

          {/* Batch 5 Passwords */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setShowBatch((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{showBatch ? c.hideBatch : c.batchToggle}</span>
            </button>

            {showBatch && (
              <div className="mt-3 space-y-2">
                {batch.map((pw, idx) => (
                  <div
                    key={idx}
                    className="astryx-panel px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-xs text-[var(--color-text-primary)] break-all select-all">
                      {pw}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(pw, idx)}
                      className="astryx-btn-secondary h-7 px-2.5 text-[11px] shrink-0"
                    >
                      {copiedBatchIdx === idx ? (
                        <Check className="w-3 h-3 text-[var(--color-success)]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Why BurnNote Section */}
      <section className="astryx-panel p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
          <Lock className="w-4 h-4 text-[var(--color-success)] shrink-0" />
          <h2>{c.whyTitle}</h2>
        </div>
        <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
          {c.whyDesc}
        </p>
        <Link
          href="/trust#sandbox"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)] hover:underline underline-offset-4"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
          <span>{c.verifyLink}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </section>

      {/* SEO FAQ */}
      <section className="space-y-3">
        <h2 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
          {c.faqTitle}
        </h2>
        <div className="astryx-surface divide-y divide-[var(--color-border)] overflow-hidden">
          {c.faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--color-overlay-hover)] transition-colors"
                >
                  <span className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)]">
                    {faq.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--color-text-tertiary)] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

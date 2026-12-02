'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  KeyRound,
  ServerOff,
  ArrowUpRight,
  ChevronDown,
  Terminal,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export default function HomeTrustSection() {
  const { lang } = useLanguage();
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const copy = {
    uk: {
      eyebrow: 'Верифікація без сліпої довіри',
      title: 'Що бачить наш сервер — і чого він ніколи не отримує',
      ctaSandbox: 'Перевірити у живій пісочниці',
      ctaAudit: 'Живий аудит безпеки',
      browserTitle: 'Тільки у вашому браузері',
      browserTag: '0% на сервер',
      browserUrlNote: 'Ключ живе після # — браузер фізично не відправляє його в HTTP-запитах (RFC 3986).',
      serverTitle: 'Фактичний запис на сервері',
      serverTag: 'Лише v4 шифротекст',
      serverNote: 'Навіть довжина пароля прихована випадковим паддінгом (512B+). Після 1 читання запис знищується SQL DELETE.',
      faqHeading: 'Коротко на головні сумніви',
      moreFaq: 'Усі відповіді та модель загроз',
      faqs: [
        {
          q: 'Чи можуть адміни BurnNote прочитати мою нотатку?',
          a: 'Ні. Шифрування виконується локально в браузері (Web Crypto API), а 256-бітний ключ залишається в #key=... і ніколи не передається на сервер.',
        },
        {
          q: 'Як я можу переконатися в цьому самостійно?',
          a: 'Відкрийте вкладку Network у DevTools (F12) перед створенням нотатки або протестуйте нашу живу локальну пісочницю на сторінці /trust.',
        },
        {
          q: 'Чи не спалить нотатку прев’ю посилання в Telegram або Slack?',
          a: 'Ні. Боти прев’ю блокуються на рівні WAF, а сама нотатка відкривається лише після ручного натискання кнопки «Розшифрувати» на екрані Shield Gate.',
        },
        {
          q: 'Що залишається на сервері після того, як секрет прочитали?',
          a: 'Нічого. Запис у базі знищується атомарним SQL DELETE (FOR UPDATE), а зашифровані файли негайно стираються зі сховища.',
        },
      ],
    },
    en: {
      eyebrow: 'Verifiable Privacy · Zero Blind Trust',
      title: 'What our server sees — and what never leaves your device',
      ctaSandbox: 'Test in live sandbox',
      ctaAudit: 'Live security audit',
      browserTitle: 'Strictly in your browser',
      browserTag: '0% sent to server',
      browserUrlNote: 'The key stays after # — browsers never send URL fragments in HTTP requests (RFC 3986).',
      serverTitle: 'Actual database payload',
      serverTag: 'v4 ciphertext only',
      serverNote: 'Even your secret length is masked by CSPRNG padding (512B+). Deleted via atomic SQL DELETE after read.',
      faqHeading: 'Quick answers to common doubts',
      moreFaq: 'Full Threat Model & FAQ',
      faqs: [
        {
          q: 'Can BurnNote admins read my note?',
          a: 'No. Encryption runs locally via the native Web Crypto API, and the 256-bit key stays in the URL #fragment which never reaches our server.',
        },
        {
          q: 'How can I verify this myself?',
          a: 'Open DevTools → Network (F12) while creating a test note, or run our live offline encryption & tamper test on /trust.',
        },
        {
          q: 'Will Telegram, Slack, or Discord link previews burn my note?',
          a: 'No. Preview bots are blocked at the Edge WAF and notes are never consumed on simple GET requests — manual Shield Gate confirmation is required.',
        },
        {
          q: 'What stays on your servers after a note is read?',
          a: 'Nothing. The ciphertext row is purged immediately by an atomic SQL DELETE (FOR UPDATE), and encrypted file blobs are wiped right away.',
        },
      ],
    },
    pl: {
      eyebrow: 'Weryfikowalna prywatność · Zero ślepego zaufania',
      title: 'Co widzi nasz serwer — a co nigdy nie opuszcza przeglądarki',
      ctaSandbox: 'Przetestuj w piaskownicy',
      ctaAudit: 'Audyt na żywo',
      browserTitle: 'Wyłącznie w Twojej przeglądarce',
      browserTag: '0% na serwer',
      browserUrlNote: 'Klucz po znaku # nigdy nie jest wysyłany w żądaniach HTTP (RFC 3986).',
      serverTitle: 'Faktyczny zapis na serwerze',
      serverTag: 'Tylko szyfrogram v4',
      serverNote: 'Nawet długość sekretu ukrywa losowy padding (512B+). Po odczycie rekord znika przez SQL DELETE.',
      faqHeading: 'Krótkie odpowiedzi na najczęstsze pytania',
      moreFaq: 'Pełny model zagrożeń i FAQ',
      faqs: [
        {
          q: 'Czy administratorzy BurnNote mogą przeczytać moją notatkę?',
          a: 'Nie. Szyfrowanie działa lokalnie w przeglądarce (Web Crypto API), a 256-bitowy klucz pozostaje w #key=... i nie trafia na serwer.',
        },
        {
          q: 'Jak mogę to samodzielnie zweryfikować?',
          a: 'Otwórz zakładkę Network w DevTools (F12) lub uruchom nasz interaktywny test szyfrowania na stronie /trust.',
        },
        {
          q: 'Czy podgląd linku w Telegramie lub Slacku spali notatkę?',
          a: 'Nie. Boty są blokowane przez Edge WAF, a odczyt wymaga ręcznego kliknięcia przycisku na ekranie Shield Gate.',
        },
        {
          q: 'Co zostaje na serwerze po odczytaniu sekretu?',
          a: 'Nic. Zaszyfrowany rekord jest natychmiast usuwany przez atomowy SQL DELETE, a pliki kasowane ze schowka.',
        },
      ],
    },
    de: {
      eyebrow: 'Überprüfbare Privatsphäre · Kein blindes Vertrauen',
      title: 'Was unser Server sieht — und was Ihr Gerät niemals verlässt',
      ctaSandbox: 'Live-Sandbox testen',
      ctaAudit: 'Live-Sicherheitsaudit',
      browserTitle: 'Nur in Ihrem Browser',
      browserTag: '0% an den Server',
      browserUrlNote: 'Der Schlüssel nach # wird von Browsern nie in HTTP-Anfragen übertragen (RFC 3986).',
      serverTitle: 'Tatsächlicher Server-Datensatz',
      serverTag: 'Nur v4-Chiffretext',
      serverNote: 'Selbst die Länge wird per CSPRNG-Padding (512B+) verborgen. Nach dem Lesen folgt atomares SQL DELETE.',
      faqHeading: 'Kurze Antworten auf häufige Zweifel',
      moreFaq: 'Bedrohungsmodell & alle FAQ',
      faqs: [
        {
          q: 'Können BurnNote-Admins meine Notiz lesen?',
          a: 'Nein. Die Verschlüsselung erfolgt lokal per Web Crypto API und der 256-Bit-Schlüssel bleibt im URL-Fragment #key=...',
        },
        {
          q: 'Wie kann ich das selbst überprüfen?',
          a: 'Öffnen Sie DevTools → Network (F12) beim Erstellen einer Testnotiz oder nutzen Sie unsere Live-Sandbox unter /trust.',
        },
        {
          q: 'Verbrennen Link-Vorschauen in Telegram oder Slack die Notiz?',
          a: 'Nein. Vorschau-Bots werden am Edge WAF blockiert und das Entschlüsseln erfordert einen manuellen Klick im Shield Gate.',
        },
        {
          q: 'Was bleibt nach dem Lesen auf dem Server?',
          a: 'Nichts. Der Datensatz wird sofort per atomarem SQL DELETE gelöscht und Dateiblobs werden unmittelbar entfernt.',
        },
      ],
    },
  }[lang];

  return (
    <section className="pt-8 border-t border-[var(--color-border)] space-y-8">
      {/* Side-by-side Proof Strip */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
              {copy.eyebrow}
            </span>
            <h2 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {copy.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            <Link
              href="/trust#sandbox"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-text-primary)] underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)] transition-colors"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{copy.ctaSandbox}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/trust#audit"
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
              <span>{copy.ctaAudit}</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Client-side */}
          <div className="astryx-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
                <KeyRound className="w-3.5 h-3.5 text-[var(--color-success)]" />
                <span>{copy.browserTitle}</span>
              </div>
              <span className="astryx-badge-success px-2 py-0.5 text-[10px] font-mono">
                {copy.browserTag}
              </span>
            </div>
            <div className="p-2.5 rounded-[var(--radius-inner)] bg-[var(--color-background-code)] border border-[var(--color-border)] font-mono text-[11px] text-[var(--color-text-primary)] space-y-1 overflow-x-auto">
              <div>
                <span className="text-[var(--color-text-tertiary)]">plaintext:</span> &quot;DB_PASS=s3cr3t_9xK2&quot;
              </div>
              <div className="truncate">
                <span className="text-[var(--color-text-tertiary)]">fragment: </span>
                <span className="text-[var(--color-success-text)]">#key=9fA4...k8Z1 (256-bit)</span>
              </div>
            </div>
            <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
              {copy.browserUrlNote}
            </p>
          </div>

          {/* Server-side */}
          <div className="astryx-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
                <ServerOff className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                <span>{copy.serverTitle}</span>
              </div>
              <span className="astryx-badge px-2 py-0.5 text-[10px] font-mono">
                {copy.serverTag}
              </span>
            </div>
            <div className="p-2.5 rounded-[var(--radius-inner)] bg-[var(--color-background-code)] border border-[var(--color-border)] font-mono text-[11px] text-[var(--color-text-secondary)] space-y-1 overflow-x-auto">
              <div className="truncate">
                <span className="text-[var(--color-text-tertiary)]">ciphertext:</span> &quot;v4:mR7q9...:8xK2p...&quot;
              </div>
              <div>
                <span className="text-[var(--color-text-tertiary)]">key:       </span>
                <span className="text-[var(--color-text-primary)]">null (never received)</span>
              </div>
            </div>
            <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
              {copy.serverNote}
            </p>
          </div>
        </div>
      </div>

      {/* Compact Trust FAQ */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <h3 className="font-mono text-xs uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {copy.faqHeading}
          </h3>
          <Link
            href="/trust#faq"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] underline underline-offset-4 decoration-[var(--color-border-emphasized)] hover:decoration-[var(--color-text-primary)] transition-colors self-start sm:self-auto"
          >
            <span>{copy.moreFaq}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="astryx-surface divide-y divide-[var(--color-border)] overflow-hidden">
          {copy.faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-[var(--color-overlay-hover)] transition-colors"
                >
                  <span className="text-xs sm:text-[13px] font-medium text-[var(--color-text-primary)]">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--color-text-tertiary)] shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-3.5 text-xs text-[var(--color-text-secondary)] leading-relaxed">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

'use client';

import React from 'react';
import Link from 'next/link';
import {
  Check,
  Minus,
  ShieldCheck,
  ArrowRight,
  Terminal,
  Flame,
  Lock,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

type SupportLevel = 'yes' | 'partial' | 'no';

interface CompareRow {
  feature: string;
  burnnote: { level: SupportLevel; note: string };
  privnote: { level: SupportLevel; note: string };
  ots: { level: SupportLevel; note: string };
}

function StatusCell({
  level,
  note,
  highlight = false,
}: {
  level: SupportLevel;
  note: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-start gap-2">
      {level === 'yes' ? (
        <Check
          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
            highlight ? 'text-[var(--color-success)]' : 'text-[var(--color-text-secondary)]'
          }`}
        />
      ) : (
        <Minus className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--color-text-tertiary)]" />
      )}
      <span
        className={
          highlight
            ? 'text-[var(--color-text-primary)] font-medium'
            : 'text-[var(--color-text-secondary)]'
        }
      >
        {note}
      </span>
    </div>
  );
}

export default function CompareClient() {
  const { lang } = useLanguage();

  const c = {
    uk: {
      eyebrow: 'Технічне порівняння · Альтернатива Privnote та OneTimeSecret',
      title: 'BurnNote vs Privnote vs OneTimeSecret',
      subtitle:
        'Чесне технічне порівняння сервісів одноразових самознищуваних нотаток: шифрування в браузері (Zero-Knowledge), захист від ботів прев’ю, файли та перевірка без сліпої довіри.',
      ctaCreate: 'Спробувати BurnNote безкоштовно',
      ctaSandbox: 'Перевірити криптографію наживо',
      colFeature: 'Можливість / Захист',
      rows: [
        {
          feature: 'Клієнтське шифрування у браузері (Zero-Knowledge)',
          burnnote: { level: 'yes', note: 'AES-256-GCM v4 + AAD, ключ тільки в #key=' },
          privnote: { level: 'partial', note: 'Клієнтське шифрування, але закритий формат без live-перевірки' },
          ots: { level: 'no', note: 'Базова версія шифрує секрет на стороні сервера' },
        },
        {
          feature: 'Приховування довжини пароля / PIN (Padding)',
          burnnote: { level: 'yes', note: 'CSPRNG-бакети (512B+) — 4 символи виглядають як 24 слова' },
          privnote: { level: 'no', note: 'Немає вирівнювання довжини' },
          ots: { level: 'no', note: 'Немає клієнтського паддінгу' },
        },
        {
          feature: 'Захист від ботів прев’ю Telegram / Slack / Discord',
          burnnote: { level: 'yes', note: 'Shield Gate + IP-прив’язаний одноразовий квиток + Edge WAF' },
          privnote: { level: 'partial', note: 'Сторінка підтвердження (інколи спрацьовує кеш)' },
          ots: { level: 'partial', note: 'Сторінка підтвердження без клієнтського ключа' },
        },
        {
          feature: 'Зашифровані файли (PDF, .env, ZIP, ключі)',
          burnnote: { level: 'yes', note: 'Бінарне шифрування BNF4 до 5 МБ (Free) / 50 МБ (Pro) / 250 МБ (Enterprise)' },
          privnote: { level: 'no', note: 'Лише звичайний текст' },
          ots: { level: 'no', note: 'Лише звичайний текст' },
        },
        {
          feature: 'Двоканальний захист Split-Key 2FA (окремо лінк і ключ)',
          burnnote: { level: 'yes', note: 'Вбудовано з 1-кліковим розділенням' },
          privnote: { level: 'no', note: 'Не підтримується' },
          ots: { level: 'no', note: 'Не підтримується' },
        },
        {
          feature: 'Захист паролем + криптографічне підмішування в ключ',
          burnnote: { level: 'yes', note: 'PBKDF2-SHA256 (600 000 ітерацій + унікальна сіль)' },
          privnote: { level: 'partial', note: 'Базовий пароль без відкритої специфікації KDF' },
          ots: { level: 'partial', note: 'Серверна перевірка passphrase' },
        },
        {
          feature: 'Захист екрана отримувача (Hold-to-Peek, No-Copy, Decoy)',
          burnnote: { level: 'yes', note: 'Zero-DOM маскування, Ctrl+Shift+D Decoy, анти-друк PDF' },
          privnote: { level: 'no', note: 'Немає' },
          ots: { level: 'no', note: 'Немає' },
        },
        {
          feature: 'Відкликати й спалити нотатку ДО прочитання',
          burnnote: { level: 'yes', note: 'Миттєве знищення автором + статус прочитання' },
          privnote: { level: 'partial', note: 'Ручне відкриття власного посилання' },
          ots: { level: 'yes', note: 'Кнопка Burn' },
        },
        {
          feature: 'Зворотний запит секрету у клієнта (/request)',
          burnnote: { level: 'yes', note: 'Готове посилання-запит без реєстрації' },
          privnote: { level: 'no', note: 'Немає' },
          ots: { level: 'no', note: 'Немає' },
        },
        {
          feature: 'Жива перевірка Zero-Knowledge у браузері (/trust)',
          burnnote: { level: 'yes', note: 'Інтерактивна пісочниця + офлайн-тест + чистий WebCrypto код' },
          privnote: { level: 'no', note: 'Немає' },
          ots: { level: 'no', note: 'Немає' },
        },
      ] as CompareRow[],
      summaryTitle: 'Чому розробники та команди обирають BurnNote як альтернативу Privnote',
      summaryCards: [
        {
          title: 'Справжній Zero-Knowledge, який можна перевірити за 30 секунд',
          desc: 'На відміну від сервісів, які шифрують текст на сервері, BurnNote виконує AES-256-GCM у вашому браузері й дозволяє перевірити це офлайн або в DevTools.',
        },
        {
          title: 'Створено для .env, API-токенів і конфіденційних файлів',
          desc: 'Режим коду з локальним сканером секретів, захист від прихованих BiDi-символів та бінарне шифрування файлів до 250 МБ.',
        },
        {
          title: 'Без реклами, трекерів і прив’язки банківських карток',
          desc: 'Повний відкритий список cookies (/privacy), нуль рекламних пікселів і приватна оплата криптовалютою без автосписань.',
        },
      ],
      bottomNote:
        'Примітка: порівняння складено на основі публічно задокументованих можливостей безкоштовних/стандартних версій сервісів. Усі криптографічні властивості BurnNote можна самостійно перевірити на сторінці /trust.',
    },
    en: {
      eyebrow: 'Technical Comparison · Privnote & OneTimeSecret Alternative',
      title: 'BurnNote vs Privnote vs OneTimeSecret',
      subtitle:
        'A direct, factual engineering comparison of self-destructing note services: true client-side Zero-Knowledge encryption, link-preview bot protection, encrypted files, and live cryptographic verification.',
      ctaCreate: 'Try BurnNote Free',
      ctaSandbox: 'Verify Cryptography Live',
      colFeature: 'Capability / Security Layer',
      rows: [
        {
          feature: 'Client-side browser encryption (Zero-Knowledge)',
          burnnote: { level: 'yes', note: 'AES-256-GCM v4 + AAD, 256-bit key strictly in #key=' },
          privnote: { level: 'partial', note: 'Client encryption without live interactive verification' },
          ots: { level: 'no', note: 'Standard service encrypts secrets server-side' },
        },
        {
          feature: 'Length-hiding padding (masks PIN / password length)',
          burnnote: { level: 'yes', note: 'CSPRNG buckets (512B+) — a 4-digit PIN looks identical to a seed phrase' },
          privnote: { level: 'no', note: 'No length-hiding padding' },
          ots: { level: 'no', note: 'No client-side padding' },
        },
        {
          feature: 'Telegram / Slack / Discord preview-bot protection',
          burnnote: { level: 'yes', note: 'Shield Gate + IP-bound single-use ticket + Edge WAF' },
          privnote: { level: 'partial', note: 'Manual confirmation screen' },
          ots: { level: 'partial', note: 'Confirmation screen (server-held secret)' },
        },
        {
          feature: 'Encrypted file attachments (.env, PDF, ZIP, keys)',
          burnnote: { level: 'yes', note: 'Binary BNF4 encryption up to 5 MB (Free) / 50 MB (Pro) / 250 MB (Enterprise)' },
          privnote: { level: 'no', note: 'Plain text only' },
          ots: { level: 'no', note: 'Plain text only' },
        },
        {
          feature: 'Two-Channel Split-Key 2FA (send URL & key separately)',
          burnnote: { level: 'yes', note: 'Built-in 1-click Split-Key delivery' },
          privnote: { level: 'no', note: 'Not available' },
          ots: { level: 'no', note: 'Not available' },
        },
        {
          feature: 'Passphrase lock mixed cryptographically into key',
          burnnote: { level: 'yes', note: 'PBKDF2-SHA256 (600,000 iterations + unique per-note salt)' },
          privnote: { level: 'partial', note: 'Basic password prompt' },
          ots: { level: 'partial', note: 'Server-side passphrase verification' },
        },
        {
          feature: 'Recipient screen defense (Hold-to-Peek, No-Copy, Decoy)',
          burnnote: { level: 'yes', note: 'Zero-DOM unmount, Ctrl+Shift+D Decoy, anti-print PDF' },
          privnote: { level: 'no', note: 'Not available' },
          ots: { level: 'no', note: 'Not available' },
        },
        {
          feature: 'Revoke & burn note BEFORE recipient opens it',
          burnnote: { level: 'yes', note: 'Instant sender revoke + live read/burn status' },
          privnote: { level: 'partial', note: 'Requires opening your own link' },
          ots: { level: 'yes', note: 'Burn button supported' },
        },
        {
          feature: 'Request a secret link from clients (/request)',
          burnnote: { level: 'yes', note: 'Zero-signup reverse secret request flow' },
          privnote: { level: 'no', note: 'Not available' },
          ots: { level: 'no', note: 'Not available' },
        },
        {
          feature: 'Live in-browser Zero-Knowledge verification (/trust)',
          burnnote: { level: 'yes', note: 'Interactive sandbox + Offline test + vanilla WebCrypto script' },
          privnote: { level: 'no', note: 'Not available' },
          ots: { level: 'no', note: 'Not available' },
        },
      ] as CompareRow[],
      summaryTitle: 'Why developers choose BurnNote as their Privnote & OneTimeSecret alternative',
      summaryCards: [
        {
          title: 'Verifiable Zero-Knowledge in 30 seconds',
          desc: 'Unlike tools that encrypt on the server or ask for blind trust, BurnNote runs AES-256-GCM locally and lets you prove it offline or in DevTools.',
        },
        {
          title: 'Purpose-built for .env files, API keys & encrypted attachments',
          desc: 'Includes a code/.env editor with local secret detection, BiDi Unicode sanitization, and binary BNF4 encrypted file transfers up to 250 MB.',
        },
        {
          title: 'Zero ad trackers & anonymous privacy-first billing',
          desc: 'Full transparent cookie inventory (/privacy), zero ad pixels, and crypto billing via NOWPayments with no stored cards or auto-renewals.',
        },
      ],
      bottomNote:
        'Note: Comparison reflects publicly documented capabilities of standard web offerings. Every BurnNote cryptographic claim can be independently verified live on /trust.',
    },
    pl: {
      eyebrow: 'Porównanie techniczne · Alternatywa dla Privnote i OneTimeSecret',
      title: 'BurnNote vs Privnote vs OneTimeSecret',
      subtitle:
        'Rzeczowe porównanie serwisów do samozacierających się notatek: prawdziwe szyfrowanie Zero-Knowledge w przeglądarce, ochrona przed botami podglądu i szyfrowane pliki.',
      ctaCreate: 'Wypróbuj BurnNote za darmo',
      ctaSandbox: 'Przetestuj kryptografię na żywo',
      colFeature: 'Funkcja / Warstwa bezpieczeństwa',
      rows: [
        {
          feature: 'Szyfrowanie po stronie przeglądarki (Zero-Knowledge)',
          burnnote: { level: 'yes', note: 'AES-256-GCM v4 + AAD, klucz tylko w #key=' },
          privnote: { level: 'partial', note: 'Szyfrowanie klienckie bez interaktywnego testu' },
          ots: { level: 'no', note: 'Standardowo szyfrowanie po stronie serwera' },
        },
        {
          feature: 'Ukrywanie długości sekretu (CSPRNG Padding)',
          burnnote: { level: 'yes', note: 'Bloki 512B+ ukrywają długość PIN-u i hasła' },
          privnote: { level: 'no', note: 'Brak' },
          ots: { level: 'no', note: 'Brak' },
        },
        {
          feature: 'Ochrona przed botami Telegram / Slack / Discord',
          burnnote: { level: 'yes', note: 'Shield Gate + jednorazowy bilet IP + Edge WAF' },
          privnote: { level: 'partial', note: 'Ekran potwierdzenia' },
          ots: { level: 'partial', note: 'Ekran potwierdzenia' },
        },
        {
          feature: 'Zaszyfrowane załączniki (.env, PDF, ZIP)',
          burnnote: { level: 'yes', note: 'Binarne BNF4 do 5 MB (Free) / 50 MB (Pro) / 250 MB (Enterprise)' },
          privnote: { level: 'no', note: 'Tylko tekst' },
          ots: { level: 'no', note: 'Tylko tekst' },
        },
        {
          feature: 'Tryb dwukanałowy Split-Key 2FA',
          burnnote: { level: 'yes', note: 'Wbudowane rozdzielenie linku i klucza' },
          privnote: { level: 'no', note: 'Brak' },
          ots: { level: 'no', note: 'Brak' },
        },
        {
          feature: 'Ochrona hasłem PBKDF2-600k + mieszanie z kluczem',
          burnnote: { level: 'yes', note: 'PBKDF2-SHA256 (600 000 iteracji + unikalna sól)' },
          privnote: { level: 'partial', note: 'Podstawowe hasło' },
          ots: { level: 'partial', note: 'Weryfikacja po stronie serwera' },
        },
        {
          feature: 'Interaktywna weryfikacja Zero-Knowledge (/trust)',
          burnnote: { level: 'yes', note: 'Piaskownica + test offline + skrypt WebCrypto' },
          privnote: { level: 'no', note: 'Brak' },
          ots: { level: 'no', note: 'Brak' },
        },
      ] as CompareRow[],
      summaryTitle: 'Dlaczego zespoły wybierają BurnNote jako alternatywę dla Privnote',
      summaryCards: [
        {
          title: 'Weryfikowalne Zero-Knowledge w 30 sekund',
          desc: 'Szyfrowanie działa lokalnie w przeglądarce — możesz to sprawdzić w DevTools lub w trybie offline.',
        },
        {
          title: 'Stworzone dla plików .env, kluczy API i załączników',
          desc: 'Tryb kodu, lokalne wykrywanie sekretów i binarne szyfrowanie plików do 250 MB.',
        },
        {
          title: 'Zero trackerów reklamowych',
          desc: 'Jawna lista cookies (/privacy) oraz płatności kryptowalutowe bez kart i automatycznych przedłużeń.',
        },
      ],
      bottomNote:
        'Uwaga: porównanie opiera się na publicznie dostępnych informacjach o standardowych wersjach usług.',
    },
    de: {
      eyebrow: 'Technischer Vergleich · Privnote- & OneTimeSecret-Alternative',
      title: 'BurnNote vs. Privnote vs. OneTimeSecret',
      subtitle:
        'Ein ehrlicher technischer Vergleich von Diensten für selbstzerstörende Notizen: echtes clientseitiges Zero-Knowledge, Schutz vor Link-Vorschau-Bots und verschlüsselte Dateien.',
      ctaCreate: 'BurnNote kostenlos testen',
      ctaSandbox: 'Kryptografie live prüfen',
      colFeature: 'Funktion / Sicherheitsstufe',
      rows: [
        {
          feature: 'Clientseitige Browser-Verschlüsselung (Zero-Knowledge)',
          burnnote: { level: 'yes', note: 'AES-256-GCM v4 + AAD, Schlüssel nur in #key=' },
          privnote: { level: 'partial', note: 'Client-Verschlüsselung ohne Live-Verifikation' },
          ots: { level: 'no', note: 'Standardversion verschlüsselt serverseitig' },
        },
        {
          feature: 'Längenverbergendes Padding (CSPRNG)',
          burnnote: { level: 'yes', note: '512B+ Buckets verbergen PIN- und Passwortlänge' },
          privnote: { level: 'no', note: 'Nicht vorhanden' },
          ots: { level: 'no', note: 'Nicht vorhanden' },
        },
        {
          feature: 'Schutz vor Telegram / Slack / Discord Vorschau-Bots',
          burnnote: { level: 'yes', note: 'Shield Gate + IP-gebundenes Einmal-Ticket + Edge WAF' },
          privnote: { level: 'partial', note: 'Bestätigungsseite' },
          ots: { level: 'partial', note: 'Bestätigungsseite' },
        },
        {
          feature: 'Verschlüsselte Dateianhänge (.env, PDF, ZIP)',
          burnnote: { level: 'yes', note: 'Binäres BNF4 bis 5 MB (Free) / 50 MB (Pro) / 250 MB (Enterprise)' },
          privnote: { level: 'no', note: 'Nur Text' },
          ots: { level: 'no', note: 'Nur Text' },
        },
        {
          feature: 'Zwei-Kanal Split-Key 2FA (Link & Schlüssel trennen)',
          burnnote: { level: 'yes', note: 'Integrierter 1-Klick-Split-Key-Modus' },
          privnote: { level: 'no', note: 'Nicht vorhanden' },
          ots: { level: 'no', note: 'Nicht vorhanden' },
        },
        {
          feature: 'Passwortschutz PBKDF2-600k + Dual-Key-Ableitung',
          burnnote: { level: 'yes', note: 'PBKDF2-SHA256 (600.000 Iterationen + Salt)' },
          privnote: { level: 'partial', note: 'Einfaches Passwort' },
          ots: { level: 'partial', note: 'Serverseitige Passphrase' },
        },
        {
          feature: 'Live-Verifikation im Browser (/trust)',
          burnnote: { level: 'yes', note: 'Sandbox + Offline-Test + Standard-WebCrypto-Code' },
          privnote: { level: 'no', note: 'Nicht vorhanden' },
          ots: { level: 'no', note: 'Nicht vorhanden' },
        },
      ] as CompareRow[],
      summaryTitle: 'Warum Entwickler BurnNote als Privnote-Alternative nutzen',
      summaryCards: [
        {
          title: 'Überprüfbares Zero-Knowledge in 30 Sekunden',
          desc: 'Verschlüsselung läuft lokal im Browser — jederzeit in den DevTools oder offline überprüfbar.',
        },
        {
          title: 'Gemacht für .env-Dateien, API-Keys & Anhänge',
          desc: 'Code-Modus, lokale Geheimnis-Erkennung und binäre BNF4-Dateiverschlüsselung bis 250 MB.',
        },
        {
          title: 'Keine Werbe-Tracker & keine gespeicherten Kreditkarten',
          desc: 'Offenes Cookie-Verzeichnis (/privacy) und datenschutzfreundliche Krypto-Zahlungen ohne Abo-Falle.',
        },
      ],
      bottomNote:
        'Hinweis: Der Vergleich basiert auf öffentlich dokumentierten Standardfunktionen der jeweiligen Webdienste.',
    },
  }[lang];

  return (
    <div className="max-w-4xl mx-auto space-y-10 sm:space-y-14 pb-8">
      {/* Editorial Hero */}
      <section className="space-y-4 pt-1">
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

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link href="/" className="astryx-btn-primary h-9 px-4 text-xs">
            <Flame className="w-3.5 h-3.5" />
            <span>{c.ctaCreate}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href="/trust#sandbox" className="astryx-btn-secondary h-9 px-4 text-xs">
            <Terminal className="w-3.5 h-3.5" />
            <span>{c.ctaSandbox}</span>
          </Link>
        </div>
      </section>

      {/* Comparison Matrix */}
      <section className="astryx-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-background-subtle)] font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--color-text-tertiary)]">
                <th className="py-3.5 px-4 font-medium min-w-[200px]">{c.colFeature}</th>
                <th className="py-3.5 px-4 font-semibold text-[var(--color-text-primary)] min-w-[210px]">
                  BurnNote
                </th>
                <th className="py-3.5 px-4 font-medium min-w-[180px]">Privnote</th>
                <th className="py-3.5 px-4 font-medium min-w-[180px]">OneTimeSecret</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {c.rows.map((row, idx) => (
                <tr key={idx} className="align-top">
                  <td className="py-3.5 px-4 font-semibold text-[var(--color-text-primary)] leading-relaxed">
                    {row.feature}
                  </td>
                  <td className="py-3.5 px-4 bg-[var(--color-background-subtle)]/50 leading-relaxed">
                    <StatusCell level={row.burnnote.level} note={row.burnnote.note} highlight />
                  </td>
                  <td className="py-3.5 px-4 leading-relaxed">
                    <StatusCell level={row.privnote.level} note={row.privnote.note} />
                  </td>
                  <td className="py-3.5 px-4 leading-relaxed">
                    <StatusCell level={row.ots.level} note={row.ots.note} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3 Pillars */}
      <section className="space-y-5">
        <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
          {c.summaryTitle}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {c.summaryCards.map((card, idx) => (
            <div key={idx} className="astryx-surface p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--color-text-tertiary)]">
                {idx === 0 ? (
                  <ShieldCheck className="w-4 h-4 text-[var(--color-success)]" />
                ) : idx === 1 ? (
                  <Lock className="w-4 h-4 text-[var(--color-text-secondary)]" />
                ) : (
                  <Flame className="w-4 h-4 text-[var(--color-error)]" />
                )}
                <span>0{idx + 1} /</span>
              </div>
              <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">
                {card.title}
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                {card.desc}
              </p>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-[var(--color-text-tertiary)] leading-relaxed">
          {c.bottomNote}
        </p>
      </section>
    </div>
  );
}

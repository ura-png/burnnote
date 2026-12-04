'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  ServerOff,
  Cookie,
  Database,
  Mail,
  ArrowRight,
  Lock,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { SUPPORT_EMAIL } from '@/components/Footer';

export default function PrivacyPolicyClient() {
  const { lang } = useLanguage();

  const p = {
    uk: {
      eyebrow: 'Політика конфіденційності · Zero-Logging',
      title: 'Приватність, підтверджена архітектурою, а не дрібним шрифтом',
      subtitle:
        'Коротко, простою мовою й без юридичного туману: які саме технічні дані існують у BurnNote, скільки секунд вони живуть і чому ми фізично не можемо продати чи передати ваші секрети.',
      updated: 'Останнє оновлення: грудень 2026',
      s1Title: '01 / Нотатки та файли: нульове знання (Zero-Knowledge)',
      s1Points: [
        'Текст нотаток, паролі, .env-змінні та файли шифруються у вашому браузері за стандартом AES-256-GCM (v4 + AAD + приховування довжини) ще до відправки в мережу.',
        '256-бітний ключ дешифрування живе виключно у URL-фрагменті (#key=...) та оперативній пам’яті браузера і ніколи не передається на сервер.',
        'Після досягнення ліміту переглядів (за замовчуванням — 1) або завершення таймера TTL зашифрований запис видаляється атомарним SQL DELETE, а зашифрований файл — негайно стирається зі сховища.',
        'Резервних копій прочитаних або знищених секретів не існує.',
      ],
      s2Title: '02 / Мінімальні технічні дані (анти-спам та безпека)',
      s2Points: [
        'Для захисту від DDoS, спаму та підбору паролів використовуються короткоживучі лічильники запитів (Redis / PostgreSQL / пам’ять сервера на кілька хвилин), а журнали інцидентів безпеки фіксують IP лише при виявленні атак або авто-банів. Для звичайного створення чи спалення нотаток зберігається лише денний ротований солений хеш (anon:<hash>), без сирого IP чи вмісту нотатки.',
        'Ми використовуємо власний безкуковий лічильник переглядів сторінок (POST /api/analytics/visit) із денним ротованим соленим хешем — без запису ID нотаток, URL-#фрагментів чи сирих IP. Жодних сторонніх рекламних мереж, пікселів (Meta Pixel, Google Ads), Vercel Analytics чи записів екрана (Hotjar/FullStory).',
        'При використанні акаунта (опційно — потрібен лише для Pro/Enterprise понад безкоштовні 5 МБ / 10 000 символів) зберігається ваша електронна пошта в Supabase Auth та активний статус підписки. При оплаті криптовалютою через NOWPayments ми не отримуємо й не зберігаємо номери банківських карток чи домашні адреси.',
      ],
      s3Title: '03 / Повний перелік cookies та локального сховища браузера',
      s3Desc:
        'Жодного стороннього трекера. Нижче — буквально кожен ключ, який BurnNote використовує у вашому браузері:',
      colKey: 'Назва ключа / cookie',
      colPlace: 'Де зберігається',
      colPurpose: 'Навіщо потрібен',
      storageRows: [
        {
          key: 'burnnote_terms_accepted',
          place: 'HttpOnly Cookie (1 рік)',
          purpose: 'Підписане підтвердження умов використання, що автоматично виставляється при створенні нотатки.',
        },
        {
          key: 'burnnote_astryx_theme',
          place: 'localStorage',
          purpose: 'Зберігає обрану вами тему оформлення (світла або темна).',
        },
        {
          key: 'burnnote_lang',
          place: 'localStorage + Cookie',
          purpose: 'Зберігає обрану мову інтерфейсу (UK / EN / PL / DE).',
        },
        {
          key: 'burnnote_terms_accepted_v1',
          place: 'localStorage',
          purpose: 'Локальний прапорець прийняття умов.',
        },
        {
          key: 'bn_v_*',
          place: 'sessionStorage (тимчасово)',
          purpose: 'Дедуплікує власний безкуковий лічильник переглядів у межах вкладки; ніколи не зберігає ID нотаток.',
        },
        {
          key: 'burnnote_created_payload / burnnote_key_*',
          place: 'sessionStorage (тимчасово)',
          purpose: 'Передає ключ між сторінками в межах однієї вкладки; стирається миттєво після показу або закриття вкладки.',
        },
        {
          key: 'sb-*-auth-token (лише якщо ви увійшли)',
          place: 'Auth Cookie (Supabase SSR)',
          purpose: 'Стандартна сесія входу Supabase Auth для акаунтів Pro / Enterprise. Гостям не встановлюється.',
        },
      ],
      s4Title: '04 / Ваші права та видалення даних',
      s4Desc:
        'Ви можете користуватися BurnNote повністю анонімно без реєстрації. Якщо ви створили акаунт і хочете повністю видалити свій профіль або маєте питання щодо приватності — напишіть на захищену пошту підтримки.',
      ctaTrust: 'Перевірити Zero-Knowledge наживо (/trust)',
      ctaHome: 'Створити секретну нотатку',
    },
    en: {
      eyebrow: 'Privacy Policy · Zero-Logging',
      title: 'Privacy enforced by architecture, not legal fine print',
      subtitle:
        'Plain, transparent, and verifiable: exactly what minimal technical data exists in BurnNote, how long it lives, and why we are technically incapable of reading, leaking, or selling your secrets.',
      updated: 'Last updated: December 2026',
      s1Title: '01 / Notes & Files: Strict Zero-Knowledge',
      s1Points: [
        'Note contents, passwords, .env variables, and attached files are encrypted locally inside your browser using AES-256-GCM (v4 + AAD + length-hiding padding) before crossing the network.',
        'The 256-bit decryption key lives strictly inside the URL #fragment (#key=...) and ephemeral browser RAM — it is never transmitted to our servers.',
        'Once the view limit (default: 1) or expiration timer (TTL) is reached, the encrypted record is permanently erased via atomic SQL DELETE and encrypted storage blobs are wiped immediately.',
        'There are no backups or recovery archives of read or burned secrets.',
      ],
      s2Title: '02 / Minimal Technical Data (Anti-Abuse & Optional Billing)',
      s2Points: [
        'To stop DDoS, spam, and brute-force attacks, BurnNote maintains short-lived rate-limit counters (Redis / PostgreSQL / server memory, expiring in minutes) and security logs with client IPs only for detected attacks or bans. Routine note creation and burn events store only a daily rotating salted hash (anon:<hash>), never plaintext or raw IPs.',
        'We run a first-party, zero-cookie page-view counter (POST /api/analytics/visit) using a daily rotating salted hash — never logging note IDs, URL #fragments, or raw IPs. Zero third-party ad networks, retargeting pixels, session replay recorders, or third-party analytics scripts.',
        'Accounts are 100% optional (only needed beyond Free 5 MB / 10,000 char limits). If you register, Supabase Auth stores your email and subscription status. Crypto payments via NOWPayments mean we never collect or store bank cards or billing addresses.',
      ],
      s3Title: '03 / Complete Cookie & Browser Storage Inventory',
      s3Desc:
        'Zero third-party trackers. Below is every single key BurnNote stores in your browser:',
      colKey: 'Cookie / Storage Key',
      colPlace: 'Location',
      colPurpose: 'Purpose',
      storageRows: [
        {
          key: 'burnnote_terms_accepted',
          place: 'HttpOnly Cookie (1 year)',
          purpose: 'HMAC-signed terms confirmation issued automatically on note submission.',
        },
        {
          key: 'burnnote_astryx_theme',
          place: 'localStorage',
          purpose: 'Remembers your light or dark appearance preference.',
        },
        {
          key: 'burnnote_lang',
          place: 'localStorage + Cookie',
          purpose: 'Remembers your selected interface language (EN / UK / PL / DE).',
        },
        {
          key: 'burnnote_terms_accepted_v1',
          place: 'localStorage',
          purpose: 'Client flag recording implicit terms acceptance.',
        },
        {
          key: 'bn_v_*',
          place: 'sessionStorage (ephemeral)',
          purpose: 'Deduplicates our first-party zero-cookie page-view counter per tab; never stores note IDs.',
        },
        {
          key: 'burnnote_created_payload / burnnote_key_*',
          place: 'sessionStorage (ephemeral)',
          purpose: 'Transfers link/key strictly within the current browser tab; wiped immediately on display or tab close.',
        },
        {
          key: 'sb-*-auth-token (signed-in users only)',
          place: 'Auth Cookie (Supabase SSR)',
          purpose: 'Standard Supabase Auth session cookie for optional Pro / Enterprise accounts. Never set for guests.',
        },
      ],
      s4Title: '04 / Your Rights & Data Deletion',
      s4Desc:
        'You can use BurnNote completely anonymously without creating an account. If you created an account and wish to permanently delete it or have any privacy question, contact our support mailbox directly.',
      ctaTrust: 'Verify Zero-Knowledge live (/trust)',
      ctaHome: 'Create a secret note',
    },
    pl: {
      eyebrow: 'Polityka prywatności · Zero-Logging',
      title: 'Prywatność gwarantowana architekturą, nie drobnym drukiem',
      subtitle:
        'Prosto i przejrzyście: jakie minimalne dane techniczne istnieją w BurnNote, jak krótko żyją i dlaczego technicznie nie możemy przeczytać ani sprzedać Twoich sekretów.',
      updated: 'Ostatnia aktualizacja: grudzień 2026',
      s1Title: '01 / Notatki i pliki: pełne Zero-Knowledge',
      s1Points: [
        'Treść notatek, hasła, zmienne .env oraz pliki są szyfrowane lokalnie w przeglądarce (AES-256-GCM v4 + AAD + padding długości) przed wysłaniem.',
        '256-bitowy klucz odszyfrowujący istnieje wyłącznie we fragmencie URL (#key=...) i nigdy nie trafia na serwer.',
        'Po osiągnięciu limitu odczytów (domyślnie 1) lub wygaśnięciu TTL szyfrogram jest trwale usuwany przez atomowy SQL DELETE, a zaszyfrowane pliki natychmiast kasowane.',
        'Nie istnieją kopie zapasowe odczytanych ani spalonych sekretów.',
      ],
      s2Title: '02 / Minimalne dane techniczne (ochrona przed nadużyciami)',
      s2Points: [
        'Aby chronić przed DDoS, spamem i brute-force, stosujemy krótkotrwałe liczniki limitów (Redis / PostgreSQL / pamięć serwera na kilka minut) oraz logi incydentów z IP wyłącznie dla wykrytych ataków lub blokad. Zwykłe utworzenie lub spalenie notatki zapisuje wyłącznie dzienny rotowany hash z solą (anon:<hash>), bez surowego IP.',
        'Używamy własnego bezciasteczkowego licznika odsłon (POST /api/analytics/visit) z dziennym rotowanym hashem — bez zapisywania ID notatek, #fragmentów URL ani surowych IP. Zero sieci reklamowych, zero zewnętrznych skryptów analitycznych i zero nagrywania sesji.',
        'Konta są opcjonalne (tylko ponad darmowe limity 5 MB / 10 000 znaków). Płatności kryptowalutowe przez NOWPayments oznaczają brak kart płatniczych i adresów rozliczeniowych.',
      ],
      s3Title: '03 / Pełna lista cookies i pamięci przeglądarki',
      s3Desc: 'Poniżej znajduje się każdy klucz używany przez BurnNote w Twojej przeglądarce:',
      colKey: 'Klucz / Cookie',
      colPlace: 'Miejsce',
      colPurpose: 'Cel',
      storageRows: [
        {
          key: 'burnnote_terms_accepted',
          place: 'HttpOnly Cookie (1 rok)',
          purpose: 'Podpisane potwierdzenie regulaminu wystawiane automatycznie przy tworzeniu notatki.',
        },
        {
          key: 'burnnote_astryx_theme',
          place: 'localStorage',
          purpose: 'Zapamiętuje wybrany motyw (jasny lub ciemny).',
        },
        {
          key: 'burnnote_lang',
          place: 'localStorage + Cookie',
          purpose: 'Zapamiętuje wybrany język interfejsu.',
        },
        {
          key: 'burnnote_terms_accepted_v1',
          place: 'localStorage',
          purpose: 'Lokalna flaga akceptacji zasad.',
        },
        {
          key: 'bn_v_*',
          place: 'sessionStorage (tymczasowe)',
          purpose: 'Deduplikuje własny bezciasteczkowy licznik odsłon w obrębie karty; nigdy nie zapisuje ID notatek.',
        },
        {
          key: 'burnnote_created_payload / burnnote_key_*',
          place: 'sessionStorage (tymczasowe)',
          purpose: 'Przekazuje klucz w obrębie jednej karty; czyszczone natychmiast po wyświetleniu lub zamknięciu karty.',
        },
        {
          key: 'sb-*-auth-token (tylko zalogowani)',
          place: 'Auth Cookie (Supabase SSR)',
          purpose: 'Sesja logowania Supabase Auth dla opcjonalnych kont Pro/Enterprise.',
        },
      ],
      s4Title: '04 / Twoje prawa i usuwanie danych',
      s4Desc:
        'Możesz korzystać z BurnNote całkowicie anonimowo. Aby usunąć opcjonalne konto lub zadać pytanie o prywatność, napisz bezpośrednio do wsparcia.',
      ctaTrust: 'Zweryfikuj Zero-Knowledge na żywo (/trust)',
      ctaHome: 'Utwórz tajną notatkę',
    },
    de: {
      eyebrow: 'Datenschutzrichtlinie · Zero-Logging',
      title: 'Privatsphäre durch Architektur statt Kleingedrucktem',
      subtitle:
        'Klar und überprüfbar: welche minimalen technischen Daten in BurnNote existieren, wie kurz sie gespeichert werden und warum wir Ihre Geheimnisse technisch nicht lesen können.',
      updated: 'Stand: Dezember 2026',
      s1Title: '01 / Notizen & Dateien: Striktes Zero-Knowledge',
      s1Points: [
        'Notizinhalte, Passwörter, .env-Variablen und Dateien werden lokal im Browser per AES-256-GCM (v4 + AAD + Längen-Padding) verschlüsselt, bevor Daten übertragen werden.',
        'Der 256-Bit-Schlüssel existiert ausschließlich im URL-Fragment (#key=...) und erreicht niemals unsere Server.',
        'Nach Erreichen des Aufruflimits (Standard: 1) oder Ablaufs der TTL wird der Datensatz per atomarem SQL DELETE gelöscht und Dateiblobs sofort entfernt.',
        'Es gibt keine Backups gelesener oder verbrannter Geheimnisse.',
      ],
      s2Title: '02 / Minimale technische Daten (Missbrauchsschutz & optionales Billing)',
      s2Points: [
        'Zur Abwehr von DDoS und Brute-Force nutzt BurnNote kurzlebige Rate-Limit-Zähler (Redis / PostgreSQL / Serverspeicher, wenige Minuten TTL) sowie Sicherheitslogs mit IP nur bei erkannten Angriffen oder Sperren. Normale Notiz-Erstellungen speichern nur einen täglich rotierenden gesalzenen Hash (anon:<hash>), niemals Klartext-IPs.',
        'Wir nutzen einen eigenen Cookie-freien Seitenaufruf-Zähler (POST /api/analytics/visit) mit täglich rotierendem Hash — ohne Notiz-IDs, URL-#Fragmente oder Roh-IPs. Keine Werbenetzwerke, keine Tracking-Pixel, keine Drittanbieter-Analyse.',
        'Konten sind optional (nur über die kostenlosen 5 MB / 10.000 Zeichen hinaus). Durch Krypto-Zahlungen über NOWPayments speichern wir weder Kreditkarten noch Rechnungsadressen.',
      ],
      s3Title: '03 / Vollständiges Cookie- & Browser-Storage-Verzeichnis',
      s3Desc: 'Kein verstecktes Drittanbieter-Tracking. Hier ist jeder einzelne Schlüssel, den BurnNote verwendet:',
      colKey: 'Schlüssel / Cookie',
      colPlace: 'Speicherort',
      colPurpose: 'Zweck',
      storageRows: [
        {
          key: 'burnnote_terms_accepted',
          place: 'HttpOnly Cookie (1 Jahr)',
          purpose: 'HMAC-signierte Bestätigung der Nutzungsbedingungen, automatisch beim Erstellen gesetzt.',
        },
        {
          key: 'burnnote_astryx_theme',
          place: 'localStorage',
          purpose: 'Speichert das gewählte Farbschema (Hell/Dunkel).',
        },
        {
          key: 'burnnote_lang',
          place: 'localStorage + Cookie',
          purpose: 'Speichert die gewählte Sprache.',
        },
        {
          key: 'burnnote_terms_accepted_v1',
          place: 'localStorage',
          purpose: 'Lokaler Hinweis zur Zustimmung.',
        },
        {
          key: 'bn_v_*',
          place: 'sessionStorage (temporär)',
          purpose: 'Dedupliziert unseren Cookie-freien Seitenaufruf-Zähler pro Tab; speichert niemals Notiz-IDs.',
        },
        {
          key: 'burnnote_created_payload / burnnote_key_*',
          place: 'sessionStorage (temporär)',
          purpose: 'Übergibt den Schlüssel nur innerhalb desselben Tabs; wird beim Schließen gelöscht.',
        },
        {
          key: 'sb-*-auth-token (nur angemeldet)',
          place: 'Auth Cookie (Supabase SSR)',
          purpose: 'Standard-Supabase-Auth-Sitzung für optionale Pro-/Enterprise-Konten.',
        },
      ],
      s4Title: '04 / Ihre Rechte & Datenlöschung',
      s4Desc:
        'Sie können BurnNote völlig anonym ohne Konto nutzen. Zur Löschung eines optionalen Kontos oder bei Datenschutzfragen schreiben Sie direkt an unseren Support.',
      ctaTrust: 'Zero-Knowledge live prüfen (/trust)',
      ctaHome: 'Geheime Notiz erstellen',
    },
  }[lang];

  return (
    <div className="max-w-4xl mx-auto space-y-10 sm:space-y-12 pb-8">
      {/* Header */}
      <section className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
          <span className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] shrink-0" />
            <span>{p.eyebrow}</span>
          </span>
          <span>{p.updated}</span>
        </div>

        <h1 className="text-2xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15] max-w-2xl">
          {p.title}
        </h1>

        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
          {p.subtitle}
        </p>
      </section>

      {/* 01 Zero Knowledge */}
      <section className="astryx-surface p-5 sm:p-6 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
          <ServerOff className="w-4 h-4 text-[var(--color-success)] shrink-0" />
          <h2>{p.s1Title}</h2>
        </div>
        <ul className="space-y-2.5 text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
          {p.s1Points.map((item, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 02 Minimal Technical Data */}
      <section className="astryx-surface p-5 sm:p-6 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
          <Database className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
          <h2>{p.s2Title}</h2>
        </div>
        <ul className="space-y-2.5 text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
          {p.s2Points.map((item, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* 03 Cookie & Storage Inventory */}
      <section className="space-y-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Cookie className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
            <h2>{p.s3Title}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)]">{p.s3Desc}</p>
        </div>

        <div className="astryx-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-background-subtle)] font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--color-text-tertiary)]">
                  <th className="py-3 px-4 font-medium">{p.colKey}</th>
                  <th className="py-3 px-4 font-medium">{p.colPlace}</th>
                  <th className="py-3 px-4 font-medium">{p.colPurpose}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {p.storageRows.map((row, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="py-3 px-4 font-mono text-[11px] font-semibold text-[var(--color-text-primary)] whitespace-nowrap">
                      {row.key}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--color-text-secondary)] whitespace-nowrap">
                      {row.place}
                    </td>
                    <td className="py-3 px-4 text-[var(--color-text-secondary)] leading-relaxed">
                      {row.purpose}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 04 Rights & Contact */}
      <section className="astryx-panel p-5 sm:p-6 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Trash2 className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
            <h2>{p.s4Title}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
            {p.s4Desc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="astryx-btn-secondary h-9 px-3.5 text-xs font-mono"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{SUPPORT_EMAIL}</span>
          </a>
          <Link href="/trust" className="astryx-btn-secondary h-9 px-4 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
            <span>{p.ctaTrust}</span>
          </Link>
          <Link href="/" className="astryx-btn-primary h-9 px-4 text-xs">
            <span>{p.ctaHome}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}

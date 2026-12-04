'use client';

import React from 'react';
import Link from 'next/link';
import {
  Flame,
  ShieldCheck,
  Mail,
  ArrowRight,
  Lock,
  Coins,
  Terminal,
  Github,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { SUPPORT_EMAIL } from '@/components/Footer';

export default function AboutClient() {
  const { lang } = useLanguage();

  const a = {
    uk: {
      eyebrow: 'Про проєкт BurnNote',
      title: 'Простий спосіб передати секрет так, щоб він не жив вічно у чатах',
      subtitle:
        'BurnNote створено для розробників, команд і звичайних людей, яким набридло залишати паролі, API-ключі та .env-файли в історії Telegram, Slack чи електронної пошти.',
      s1Title: 'Навіщо існує BurnNote',
      s1Body:
        'Більшість витоків трапляється не через злам бази, а через старий пароль у переписці, який хтось знаходить через рік. BurnNote шифрує дані локально у браузері (AES-256-GCM) із ключем у URL-#фрагменті та назавжди стирає зашифрований запис після прочитання.',
      s2Title: 'Як ми заробляємо — чесно й без продажу даних',
      s2Body:
        'Базовий функціонал повністю безкоштовний і не вимагає реєстрації: до 10 000 символів тексту, файли до 5 МБ, захист паролем PBKDF2-600k і гнучкі таймери від 5 хвилин до 24 годин. Платні плани Pro та Enterprise потрібні лише командам і користувачам, яким треба передавати великі файли (50–250 МБ), до 500 000 символів або до 20 переглядів. У нас немає реклами, сторонніх трекерів чи монетизації даних.',
      s3Title: 'Перевірка замість сліпої довіри',
      s3Body:
        'Ви можете самі переконатися у роботі шифрування: відкрийте DevTools (F12 → Network) на будь-якій сторінці або скористайтеся живою офлайн-пісочницею та інспекцією заголовків у Центрі довіри.',
      contactTitle: 'Зв’язок і безпека',
      contactDesc:
        'Питання щодо роботи сервісу, оплати, видалення опційного акаунта або звіти про вразливості (Responsible Disclosure):',
      ctaTrust: 'Центр довіри (/trust)',
      ctaPrivacy: 'Політика приватності',
      ctaHome: 'Створити нотатку',
    },
    en: {
      eyebrow: 'About BurnNote',
      title: 'A calm way to share secrets so they never live forever in chat logs',
      subtitle:
        'BurnNote is built for developers, teams, and individuals tired of leaving passwords, API keys, and .env files sitting indefinitely inside Slack, Telegram, or email history.',
      s1Title: 'Why BurnNote exists',
      s1Body:
        'Most credential leaks do not start with an exotic exploit — they start with an old password sitting in chat history a year later. BurnNote encrypts secrets locally in your browser (AES-256-GCM) with the key kept in the URL #fragment and permanently deletes the record after reading.',
      s2Title: 'Honest business model — zero data monetization',
      s2Body:
        'The core product is free forever with no signup: up to 10,000 characters, encrypted files up to 5 MB, PBKDF2-600k password lock, and flexible 5m–24h timers. Optional Pro and Enterprise tiers exist strictly for heavy workflows needing 50–250 MB attachments, up to 500,000 characters, or multi-view links. Zero ads, zero tracking pixels, zero data selling.',
      s3Title: 'Verify instead of trusting blindly',
      s3Body:
        'You can inspect everything yourself: open DevTools (F12 → Network) while creating or reading a note, or run our live offline WebCrypto sandbox in the Trust Center.',
      contactTitle: 'Contact & Security Disclosure',
      contactDesc:
        'For product support, billing questions, optional account deletion, or vulnerability reports:',
      ctaTrust: 'Trust Center (/trust)',
      ctaPrivacy: 'Privacy Policy',
      ctaHome: 'Create a note',
    },
    pl: {
      eyebrow: 'O projekcie BurnNote',
      title: 'Prosty sposób na przekazanie sekretu, który nie zostaje na zawsze w historii czatów',
      subtitle:
        'BurnNote powstał dla programistów, zespołów i użytkowników, którzy nie chcą zostawiać haseł, kluczy API i plików .env w historii Telegrama, Slacka czy poczty.',
      s1Title: 'Dlaczego powstał BurnNote',
      s1Body:
        'Większość wycieków wynika ze starych haseł pozostawionych w komunikatorach. BurnNote szyfruje dane lokalnie w przeglądarce (AES-256-GCM) z kluczem w #fragmencie URL i trwale usuwa rekord po pierwszym odczycie.',
      s2Title: 'Uczciwy model biznesowy — zero handlu danymi',
      s2Body:
        'Podstawowa wersja jest darmowa bez rejestracji: do 10 000 znaków, pliki do 5 MB, ochrona hasłem PBKDF2-600k i timery od 5 min do 24h. Płatne plany Pro i Enterprise finansują infrastrukturę dla dużych załączników (50–250 MB) i wielokrotnych odczytów. Zero reklam i trackerów.',
      s3Title: 'Weryfikacja zamiast ślepego zaufania',
      s3Body:
        'Możesz wszystko sprawdzić samodzielnie w DevTools (F12 → Network) lub uruchomić test szyfrowania offline w Centrum Zaufania.',
      contactTitle: 'Kontakt i bezpieczeństwo',
      contactDesc:
        'W sprawach wsparcia technicznego, płatności, usunięcia opcjonalnego konta lub zgłoszeń podatności:',
      ctaTrust: 'Centrum zaufania (/trust)',
      ctaPrivacy: 'Polityka prywatności',
      ctaHome: 'Utwórz notatkę',
    },
    de: {
      eyebrow: 'Über BurnNote',
      title: 'Ein ruhiger Weg, Geheimnisse zu teilen, ohne dass sie ewig in Chats bleiben',
      subtitle:
        'BurnNote richtet sich an Entwickler, Teams und Privatpersonen, die Passwörter, API-Keys und .env-Dateien nicht dauerhaft in Slack, Telegram oder E-Mail-Verläufen liegen lassen wollen.',
      s1Title: 'Warum BurnNote existiert',
      s1Body:
        'Die meisten Leaks entstehen durch alte Zugangsdaten in Chat-Verläufen. BurnNote verschlüsselt Daten lokal im Browser (AES-256-GCM) mit dem Schlüssel im URL-#Fragment und löscht den Eintrag nach dem Lesen dauerhaft.',
      s2Title: 'Ehrliches Geschäftsmodell — kein Datenverkauf',
      s2Body:
        'Die Kernfunktionen sind dauerhaft kostenlos und ohne Anmeldung nutzbar: bis zu 10.000 Zeichen, Dateien bis 5 MB, PBKDF2-600k Passwortschutz und flexible Timer von 5 Min bis 24 Std. Optionale Pro- und Enterprise-Tarife finanzieren große Dateien (50–250 MB) und Mehrfach-Aufrufe. Keine Werbung, keine Tracker.',
      s3Title: 'Prüfen statt blind vertrauen',
      s3Body:
        'Sie können alles selbst nachvollziehen: öffnen Sie DevTools (F12 → Network) oder testen Sie die Offline-Sandbox im Trust Center.',
      contactTitle: 'Kontakt & Sicherheitshinweise',
      contactDesc:
        'Für Support, Zahlungsfragen, Kontolöschung oder Sicherheitsmeldungen (Responsible Disclosure):',
      ctaTrust: 'Trust Center (/trust)',
      ctaPrivacy: 'Datenschutz',
      ctaHome: 'Notiz erstellen',
    },
  }[lang];

  return (
    <div className="max-w-4xl mx-auto space-y-10 sm:space-y-12 pb-8">
      <section className="space-y-3 pt-1">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
          <Flame className="w-3.5 h-3.5 text-[var(--color-brand)]" />
          <span>{a.eyebrow}</span>
        </div>

        <h1 className="text-2xl sm:text-[34px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15] max-w-2xl">
          {a.title}
        </h1>

        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
          {a.subtitle}
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <section className="astryx-surface p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Lock className="w-4 h-4 text-[var(--color-brand)] shrink-0" />
            <h2>{a.s1Title}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
            {a.s1Body}
          </p>
        </section>

        <section className="astryx-surface p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Coins className="w-4 h-4 text-[var(--color-success)] shrink-0" />
            <h2>{a.s2Title}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
            {a.s2Body}
          </p>
        </section>

        <section className="astryx-surface p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Terminal className="w-4 h-4 text-[var(--color-text-primary)] shrink-0" />
            <h2>{a.s3Title}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
            {a.s3Body}
          </p>
        </section>
      </div>

      <section id="contact" className="astryx-panel p-5 sm:p-6 space-y-4 scroll-mt-20">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
            <Mail className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
            <h2>{a.contactTitle}</h2>
          </div>
          <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
            {a.contactDesc}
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
          <a
            href="/.well-known/security.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="astryx-btn-secondary h-9 px-3.5 text-xs font-mono"
          >
            <span>security.txt</span>
          </a>
          <Link href="/trust" className="astryx-btn-secondary h-9 px-4 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
            <span>{a.ctaTrust}</span>
          </Link>
          <Link href="/privacy" className="astryx-btn-secondary h-9 px-4 text-xs">
            <span>{a.ctaPrivacy}</span>
          </Link>
          <a
            href="https://github.com/ura-png/burnnote"
            target="_blank"
            rel="noopener noreferrer"
            className="astryx-btn-secondary h-9 px-4 text-xs"
          >
            <Github className="w-3.5 h-3.5" />
            <span>GitHub</span>
          </a>
          <Link href="/" className="astryx-btn-primary h-9 px-4 text-xs">
            <span>{a.ctaHome}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}

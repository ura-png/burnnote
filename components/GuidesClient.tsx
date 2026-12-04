'use client';

import React from 'react';
import Link from 'next/link';
import {
  FileCode2,
  KeyRound,
  Send,
  ShieldCheck,
  ArrowRight,
  Check,
  Flame,
  Lock,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export default function GuidesClient() {
  const { lang } = useLanguage();

  const g = {
    uk: {
      eyebrow: 'Практичні інструкції · Безпечний обмін секретами',
      title: 'Як безпечно передавати паролі, .env файли та API-ключі',
      subtitle:
        'Короткі інженерні інструкції без води: чому месенджери й пошта не підходять для секретів і як передавати доступи за 15 секунд без цифрового сліду.',
      ctaCreate: 'Створити одноразову нотатку',
      ctaCompare: 'Порівняння з Privnote',
      guides: [
        {
          id: 'env-files',
          tag: '01 / DEVOPS ТА РОЗРОБНИКИ',
          title: 'Як безпечно передати .env файл, DB password або API-ключ колезі',
          problem:
            'Надсилання .env у Slack, Telegram чи на Gmail означає, що ваші ключі назавжди осідають у хмарній історії чатів, поштових бекапах і пошуковому індексі.',
          steps: [
            'Відкрийте BurnNote і перемкніть редактор у режим «Код / .env».',
            'Вставте змінні середовища або прикріпіть файл .env (до 5 МБ безкоштовно, до 50–250 МБ у Pro/Enterprise — бінарне шифрування BNF4).',
            'Залиште правило «1 перегляд (знищити одразу)» та короткий TTL (наприклад 1 год).',
            'Надішліть одноразове посилання колезі — після прочитання запис на сервері видаляється назавжди.',
          ],
          linkHref: '/',
          linkText: 'Зашифрувати .env зараз',
        },
        {
          id: 'split-key',
          tag: '02 / МАКСИМАЛЬНИЙ ЗАХИСТ (SPLIT-KEY 2FA)',
          title: 'Як передати критичний пароль, банківський PIN або seed-фразу',
          problem:
            'Якщо один месенджер скомпрометовано, звичайне посилання з ключем усередині може перехопити третя особа ще до того, як його відкриє отримувач.',
          steps: [
            'Створіть нотатку (для додаткового рівня увімкніть режим «Утримувати для перегляду» та «Заборонити копіювання»).',
            'На сторінці готового посилання розгорніть блок «Двоканальний захист (Split-Key 2FA)».',
            'Надішліть саме посилання без ключа в один канал (наприклад Telegram або Email).',
            'Надішліть окремий 256-бітний ключ іншим каналом (наприклад Signal, SMS або продиктуйте голосом).',
          ],
          linkHref: '/trust#sandbox',
          linkText: 'Перевірити як працює #key=',
        },
        {
          id: 'request-secret',
          tag: '03 / КЛІЄНТИ ТА ПІДТРИМКА',
          title: 'Як безпечно запросити доступи у клієнта, щоб він не слав пароль у чат',
          problem:
            'Клієнти майже завжди надсилають паролі від хостингу чи адмінки відкритим текстом у месенджер, бо їм складно самостійно шукати інструмент шифрування.',
          steps: [
            'Перейдіть на сторінку «Запросити секрет» (/request).',
            'Вкажіть своє ім’я/команду та що саме потрібно передати (наприклад: «Доступ до SSH / DNS»).',
            'Надішліть клієнту готове посилання-запит — реєстрація йому не потрібна.',
            'Клієнт вводить пароль у браузері, він шифрується локально (AES-256-GCM) і повертає одноразове посилання для вас.',
          ],
          linkHref: '/request',
          linkText: 'Створити посилання-запит',
        },
        {
          id: 'preview-bots',
          tag: '04 / ЗАХИСТ ВІД ПРЕВ’Ю-БОТІВ',
          title: 'Чому прев’ю посилання в Telegram, Slack чи Discord не спалює нотатку',
          problem:
            'У старих сервісах одноразових записок месенджер автоматично відкриває URL, щоб намалювати картку прев’ю — і секрет знищується ще до кліку людини.',
          steps: [
            'Edge WAF BurnNote блокує відомі боти прев’ю на мутуючих запитах.',
            'Звичайний GET-запит за URL ніколи не розшифровує і не спалює нотатку — показується захисний екран Shield Gate.',
            'Сервер видає одноразовий IP-прив’язаний крипто-квиток і знищує запис лише після явного кліку людини «Розшифрувати та прочитати».',
            'А ключ після #key= взагалі ніколи не передається ботам чи серверу (RFC 3986).',
          ],
          linkHref: '/trust#audit',
          linkText: 'Переглянути живий аудит захисту',
        },
      ],
    },
    en: {
      eyebrow: 'Practical Playbooks · Secure Secret Sharing',
      title: 'How to safely share passwords, .env files & API keys',
      subtitle:
        'Concise engineering playbooks: why chat history and email are unsafe for credentials, and how to transfer sensitive secrets in 15 seconds with zero persistent footprint.',
      ctaCreate: 'Create One-Time Note',
      ctaCompare: 'Compare vs Privnote',
      guides: [
        {
          id: 'env-files',
          tag: '01 / DEVOPS & DEVELOPERS',
          title: 'How to share a .env file, database password, or API key securely',
          problem:
            'Pasting .env secrets into Slack, Telegram, or Gmail leaves live credentials permanently indexed in cloud chat history, backups, and third-party servers.',
          steps: [
            'Open BurnNote and switch the editor to Code / .env mode.',
            'Paste your environment variables or attach your encrypted file (binary BNF4 up to 5 MB free, or 50–250 MB on Pro/Enterprise).',
            'Keep the default 1-view self-destruct rule and a short TTL (e.g. 1 hour).',
            'Share the one-time link — the moment your teammate reads it, the server record is permanently deleted.',
          ],
          linkHref: '/',
          linkText: 'Encrypt a .env secret now',
        },
        {
          id: 'split-key',
          tag: '02 / MAXIMUM SECURITY (SPLIT-KEY 2FA)',
          title: 'How to send critical passwords, PINs, or recovery phrases safely',
          problem:
            'If a single messaging app is compromised, anyone with access to the chat could open an unsplit link before the intended recipient.',
          steps: [
            'Create your note (optionally enable Hold-to-Peek and Disable Copy inside Options).',
            'On the generated link screen, open Two-Channel Split-Key 2FA Mode.',
            'Send the keyless URL over your first channel (e.g. Email or Slack).',
            'Send the separate 256-bit decryption key over a second channel (e.g. Signal, SMS, or voice call).',
          ],
          linkHref: '/trust#sandbox',
          linkText: 'Verify how #key= works live',
        },
        {
          id: 'request-secret',
          tag: '03 / CLIENTS & SUPPORT TEAMS',
          title: 'How to request credentials from a client without plaintext emails',
          problem:
            'Clients default to emailing passwords in plaintext unless you give them a zero-friction, one-click encrypted form.',
          steps: [
            'Open the Secret Request page (/request).',
            'Enter your name/team and what you need (e.g. "Staging API Token").',
            'Send the generated request URL to your client — no signup required.',
            'Your client enters the secret in their browser (AES-256-GCM encrypted locally) and sends back a one-time burn link.',
          ],
          linkHref: '/request',
          linkText: 'Generate a secret request link',
        },
        {
          id: 'preview-bots',
          tag: '04 / PREVIEW-BOT PROTECTION',
          title: 'Why Telegram, Slack & Discord link previews will not burn your secret',
          problem:
            'Messaging apps automatically crawl shared URLs to render link previews, which breaks naive one-time secret links before the recipient ever clicks.',
          steps: [
            'BurnNote Edge WAF blocks known preview-bot user agents on note mutations.',
            'Simple GET requests never consume a note — visitors always land on the Shield Gate confirmation screen first.',
            'The server requires an IP-bound single-use ticket and burns the record only when a human clicks "Decrypt & Read Note".',
            'The 256-bit key lives after #key= and never leaves the browser in HTTP requests (RFC 3986).',
          ],
          linkHref: '/trust#audit',
          linkText: 'Run live security audit',
        },
      ],
    },
    pl: {
      eyebrow: 'Praktyczne poradniki · Bezpieczne przesyłanie sekretów',
      title: 'Jak bezpiecznie wysyłać hasła, pliki .env i klucze API',
      subtitle:
        'Konkretne poradniki krok po kroku: jak przekazywać dane dostępowe w 15 sekund bez zostawiania śladów w Slacku, Telegramie czy poczcie e-mail.',
      ctaCreate: 'Utwórz jednorazową notatkę',
      ctaCompare: 'Porównanie z Privnote',
      guides: [
        {
          id: 'env-files',
          tag: '01 / DEVOPS I PROGRAMIŚCI',
          title: 'Jak bezpiecznie udostępnić plik .env lub klucz API',
          problem:
            'Wysłanie kluczy w Slacku lub e-mailu sprawia, że na stałe zostają w historii czatu i kopiach zapasowych.',
          steps: [
            'Otwórz BurnNote i przełącz edytor na tryb Kod / .env.',
            'Wklej zmienne lub załącz zaszyfrowany plik (BNF4 do 5 MB za darmo, 50–250 MB w Pro/Enterprise).',
            'Zostaw limit 1 odczytu i krótki czas wygaśnięcia TTL.',
            'Wyślij link — natychmiast po odczytaniu rekord znika z serwera.',
          ],
          linkHref: '/',
          linkText: 'Zaszyfruj .env teraz',
        },
        {
          id: 'split-key',
          tag: '02 / TRYB DWUKANAŁOWY SPLIT-KEY 2FA',
          title: 'Jak wysłać krytyczne hasło lub frazę seed dwoma kanałami',
          problem:
            'Przejęcie jednego czatu mogłoby pozwolić osobie trzeciej otworzyć zwykły link przed odbiorcą.',
          steps: [
            'Utwórz notatkę (opcjonalnie włącz Hold-to-Peek i blokadę kopiowania).',
            'Na ekranie gotowego linku otwórz tryb Split-Key 2FA.',
            'Wyślij sam adres URL bez klucza pierwszym kanałem (np. e-mail/Slack).',
            'Wyślij 256-bitowy klucz drugim kanałem (np. Signal lub SMS).',
          ],
          linkHref: '/trust#sandbox',
          linkText: 'Sprawdź działanie #key=',
        },
        {
          id: 'request-secret',
          tag: '03 / KLIENCI I WSPARCIE',
          title: 'Jak poprosić klienta o hasło bez otwartego tekstu w e-mailu',
          problem:
            'Klienci często wysyłają hasła zwykłym mailem, jeśli nie dostaną prostego formularza.',
          steps: [
            'Przejdź na stronę Prośba o sekret (/request).',
            'Wpisz swoją nazwę oraz czego dotyczy prośba.',
            'Wyślij gotowy link klientowi — bez rejestracji.',
            'Klient szyfruje hasło lokalnie w przeglądarce i odsyła jednorazowy link.',
          ],
          linkHref: '/request',
          linkText: 'Utwórz link z prośbą',
        },
      ],
    },
    de: {
      eyebrow: 'Praxis-Leitfäden · Sicheres Teilen von Geheimnissen',
      title: 'Passwörter, .env-Dateien & API-Keys sicher teilen',
      subtitle:
        'Kurze technische Anleitungen: Warum Chat-Verläufe und E-Mails unsicher sind und wie Sie Zugangsdaten in 15 Sekunden spurlos übermitteln.',
      ctaCreate: 'Einmal-Notiz erstellen',
      ctaCompare: 'Vergleich mit Privnote',
      guides: [
        {
          id: 'env-files',
          tag: '01 / DEVOPS & ENTWICKLER',
          title: '.env-Dateien, Datenbankpasswörter & API-Keys sicher weitergeben',
          problem:
            'Zugangsdaten in Slack, Teams oder E-Mails bleiben dauerhaft in Chat-Logs und Backups gespeichert.',
          steps: [
            'Öffnen Sie BurnNote und wechseln Sie in den Code- / .env-Modus.',
            'Fügen Sie Variablen ein oder hängen Sie eine verschlüsselte Datei an (BNF4 bis 5 MB kostenlos, 50–250 MB in Pro/Enterprise).',
            'Belassen Sie das Limit bei 1 Aufruf und wählen Sie eine kurze TTL.',
            'Nach dem ersten Lesen wird der Datensatz dauerhaft vom Server gelöscht.',
          ],
          linkHref: '/',
          linkText: '.env jetzt verschlüsseln',
        },
        {
          id: 'split-key',
          tag: '02 / ZWEI-KANAL SPLIT-KEY 2FA',
          title: 'Kritische Passwörter & Seed-Phrasen über zwei Kanäle senden',
          problem:
            'Ist ein Chat-Konto kompromittiert, könnte ein ungeteilter Link abgefangen werden.',
          steps: [
            'Erstellen Sie die Notiz (optional mit Hold-to-Peek & Kopierschutz).',
            'Aktivieren Sie auf der Ergebnisseite den Zwei-Kanal Split-Key-Modus.',
            'Senden Sie die schlüssellose URL über Kanal 1 (z. B. E-Mail/Slack).',
            'Senden Sie den separaten 256-Bit-Schlüssel über Kanal 2 (z. B. Signal/SMS).',
          ],
          linkHref: '/trust#sandbox',
          linkText: '#key= live überprüfen',
        },
        {
          id: 'request-secret',
          tag: '03 / KUNDEN & SUPPORT',
          title: 'Zugangsdaten sicher bei Kunden anfragen',
          problem:
            'Kunden senden Passwörter oft im Klartext per E-Mail, wenn kein einfaches Tool bereitsteht.',
          steps: [
            'Öffnen Sie „Geheimnis anfragen“ (/request).',
            'Tragen Sie Ihren Namen und die angeforderten Daten ein.',
            'Senden Sie den fertigen Anfrage-Link ohne Registrierungspflicht.',
            'Der Kunde verschlüsselt lokal im Browser und schickt einen Einmal-Link zurück.',
          ],
          linkHref: '/request',
          linkText: 'Anfrage-Link erstellen',
        },
      ],
    },
  }[lang];

  const icons = [FileCode2, KeyRound, Send, ShieldCheck];

  return (
    <div className="max-w-4xl mx-auto space-y-10 sm:space-y-14 pb-8">
      {/* Header */}
      <section className="space-y-4 pt-1">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] shrink-0" />
          <span>{g.eyebrow}</span>
        </div>

        <h1 className="text-2xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15] max-w-2xl">
          {g.title}
        </h1>

        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
          {g.subtitle}
        </p>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <Link href="/" className="astryx-btn-primary h-9 px-4 text-xs">
            <Flame className="w-3.5 h-3.5" />
            <span>{g.ctaCreate}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link href="/compare" className="astryx-btn-secondary h-9 px-4 text-xs">
            <Lock className="w-3.5 h-3.5" />
            <span>{g.ctaCompare}</span>
          </Link>
        </div>
      </section>

      {/* Playbook Cards */}
      <section className="space-y-5">
        {g.guides.map((guide, idx) => {
          const Icon = icons[idx % icons.length];
          return (
            <article
              key={guide.id}
              id={guide.id}
              className="astryx-surface p-5 sm:p-6 space-y-4 scroll-mt-20"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
                  <Icon className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  <span>{guide.tag}</span>
                </div>
                <h2 className="text-base sm:text-lg font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
                  {guide.title}
                </h2>
                <p className="text-xs sm:text-[13px] text-[var(--color-text-secondary)] leading-relaxed">
                  {guide.problem}
                </p>
              </div>

              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[var(--color-text-secondary)]">
                {guide.steps.map((step, sIdx) => (
                  <li
                    key={sIdx}
                    className="astryx-panel p-3 flex items-start gap-2.5 leading-relaxed"
                  >
                    <Check className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0 mt-0.5" />
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              <div className="pt-1">
                <Link
                  href={guide.linkHref}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-primary)] hover:underline underline-offset-4 transition-colors"
                >
                  <span>{guide.linkText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

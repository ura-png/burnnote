'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  ServerOff,
  Flame,
  Cpu,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ArrowRight,
  Terminal,
  Mail,
  FileCode2,
  EyeOff,
  Check,
  Copy,
  Sparkles,
  WifiOff,
  Code2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import {
  encryptNote,
  decryptNote,
  generateMasterKey,
  computeNoteFingerprint,
  verifyWebCryptoIntegrity,
} from '@/lib/security-and-crypto';
import { SUPPORT_EMAIL } from '@/components/Footer';

interface SandboxProof {
  plaintext: string;
  plainBytes: number;
  ciphertext: string;
  paddedBucketBytes: number;
  encryptionKey: string;
  fingerprint: string;
  durationMs: number;
}

interface TamperTestResult {
  kind: 'tamper' | 'wrong_key' | 'valid';
  status: 'rejected' | 'decrypted';
  detail: string;
}

interface HeaderAuditItem {
  name: string;
  present: boolean;
  value: string;
}

interface LiveAuditState {
  running: boolean;
  checkedAt: string | null;
  durationMs: number | null;
  secureContext: boolean;
  frameIsolated: boolean;
  webCryptoIntact: boolean;
  webCryptoReason: string | null;
  jsTrackingCookiesCount: number;
  serverStatus: 'operational' | 'error' | 'checking';
  headers: HeaderAuditItem[];
}

const INSPECTED_HEADERS = [
  'content-security-policy',
  'strict-transport-security',
  'x-frame-options',
  'referrer-policy',
  'x-content-type-options',
  'cross-origin-opener-policy',
  'permissions-policy',
];

function computeDisplayBucketSize(plainByteLength: number): number {
  const minFrame = 4 + plainByteLength;
  if (minFrame <= 512) return 512;
  if (minFrame <= 2048) return 2048;
  if (minFrame <= 4096) return 4096;
  if (minFrame <= 6144) return 6144;
  return Math.ceil(minFrame / 4096) * 4096;
}

export default function TrustCenterClient() {
  const { lang } = useLanguage();

  const c = {
    uk: {
      eyebrow: 'Центр довіри та верифікації · Zero-Knowledge',
      title: 'Не вірте нам на слово — перевірте самі',
      subtitle:
        'Будь-який сервіс може написати «надійне шифрування». Тут ви можете прямо зараз у своєму браузері протестувати реальну криптографію BurnNote, побачити точний пакет даних, який отримує сервер, і провести живу перевірку заголовків безпеки.',
      ctaCreate: 'Створити секретну нотатку',
      ctaJumpSandbox: 'Перевірити шифрування зараз',

      s1Idx: '01 / ЖИВИЙ ДОКАЗ ZERO-KNOWLEDGE',
      s1Title: 'Інтерактивна пісочниця шифрування (0 байт у мережу)',
      s1Desc:
        'Введіть будь-який тестовий текст нижче. Ваш браузер виконає ту саму функцію encryptNote (v4 AES-256-GCM + AAD + приховування довжини), що й на головній сторінці — повністю локально, без жодного запиту на сервер.',
      inputLabel: 'Тестовий секрет (залишається лише у вашій RAM):',
      inputPlaceholder: 'Введіть тестовий пароль, .env змінну або PIN...',
      sampleBtn: 'Інший приклад',
      reEncryptBtn: 'Перешифрувати новим ключем',
      browserColTitle: 'Залишається ТІЛЬКИ у вашому браузері',
      browserColBadge: '0% на сервер',
      serverColTitle: 'Точно те, що отримує сервер BurnNote',
      serverColBadge: 'Лише шифротекст',
      plainLenLabel: 'Реальний розмір секрету:',
      paddedLenLabel: 'Вирівняний бакет на сервері:',
      paddedHint:
        'Навіть довжину вашого пароля чи PIN-коду приховано випадковим CSPRNG-паддінгом — 4 символи й 24 слова виглядають однаково (512 B).',
      keyLabel: '256-бітний ключ (живе лише у #key=... фрагменті URL):',
      keyHint:
        'Згідно зі стандартом RFC 3986, браузери фізично не відправляють URL-фрагмент після # на сервер у HTTP-запитах.',
      fpLabel: 'Локальний SHA-256 код звірки:',
      copyPayload: 'Копіювати JSON',
      copied: 'Скопіювано',
      testsTitle: 'Перевірте стійкість до підміни прямо зараз:',
      btnTamper: 'Змінити 1 біт на сервері',
      btnWrongKey: 'Спробувати чужий ключ',
      btnValidKey: 'Розшифрувати реальним ключем',
      tamperRejected:
        'ВІДХИЛЕНО (AES-GCM Auth Tag / AAD mismatch). Навіть зміна 1 біта на сервері миттєво виявляється браузером і блокує розшифрування.',
      wrongKeyRejected:
        'ВІДХИЛЕНО. Без 256-бітного ключа з #fragment вміст бази даних — це математично нерозшифровний шум.',
      validDecrypted: 'УСПІШНО РОЗШИФРОВАНО локально у браузері. Цілісність 100% підтверджена:',

      devtoolsTitle: 'Як перевірити нас незалежно в DevTools за 30 секунд',
      devtoolsSteps: [
        'Відкрийте панель розробника у браузері (F12 або Cmd+Option+I) і перейдіть у вкладку Network.',
        'На головній сторінці створіть тестову нотатку, наприклад із текстом «TEST_CHECK_123».',
        'Клікніть по POST-запиту створення нотатки та відкрийте вкладку Payload / Request Body.',
        'Переконайтесь на власні очі: у запиті є лише поле "v4:..." (шифротекст). Ні тексту «TEST_CHECK_123», ні ключа після #key= у мережевому трафіку не існує.',
      ],

      s2Idx: '02 / ЖИВИЙ АУДИТ СЕРЕДОВИЩА ТА СЕРВЕРА',
      s2Title: 'Реальна діагностика безпеки прямо зараз',
      s2Desc:
        'Цей блок не показує статичні картинки — він реально виконує криптографічний тест WebCrypto та інспектує живі HTTP-заголовки відповіді нашого сервера.',
      rerunAudit: 'Перевірити знову',
      checking: 'Виконується перевірка...',
      checkTls: 'Захищене з’єднання (Secure Context / HTTPS)',
      checkWebCrypto: 'Нативний WebCrypto API + захист від підміни (v4 Self-Test)',
      checkFrame: 'Ізоляція фрейму (захист від Clickjacking)',
      checkCookies: 'Сторонні рекламні / трекінгові cookies у JS',
      checkCookiesOk: '0 cookies у document.cookie',
      checkCookiesNote: 'знайдено лише технічні/браузерні cookie',
      headersTitle: 'Живі HTTP-заголовки безпеки з нашого сервера (/api/trust/status)',
      headerPresent: 'АКТИВНО',
      headerMissing: 'НЕ ВИЯВЛЕНО (можливо локальний dev)',

      s3Idx: '03 / МАТРИЦЯ ПРОЗОРОСТІ ДАНИХ',
      s3Title: 'Що ми бачимо, а до чого фізично не маємо доступу',
      colData: 'Тип даних',
      colBrowser: 'У вашому браузері',
      colServer: 'На сервері BurnNote',
      colLifecycle: 'Коли знищується',
      matrix: [
        {
          type: 'Текст нотатки, паролі, .env',
          browser: 'Шифрується локально (AES-256-GCM v4 + AAD) і стирається з RAM',
          server: 'Ніколи не отримує (0 байт відкритого тексту)',
          lifecycle: 'Не існує на сервері',
        },
        {
          type: '256-бітний ключ (#key=...)',
          browser: 'Генерується CSPRNG, зберігається лише в URL-фрагменті',
          server: 'Ніколи не отримує (RFC 3986)',
          lifecycle: 'Зникає при закритті вкладки',
        },
        {
          type: 'Зашифрований контейнер (v4:...)',
          browser: 'Формується з випадковим паддінгом довжини (512B+)',
          server: 'Тимчасово зберігається як нечитабельний рядок у БД',
          lifecycle: 'Атомарний SQL DELETE (FOR UPDATE) після першого читання або TTL',
        },
        {
          type: 'Файли (Pro / Enterprise)',
          browser: 'Бінарне шифрування BNF4 до завантаження; назва файлу теж шифрується',
          server: 'Лише закритий .bin блоб у приватному сховищі',
          lifecycle: 'Миттєве видалення після завантаження, спалення або закінчення TTL',
        },
        {
          type: 'Додатковий пароль (опційно)',
          browser: 'PBKDF2-SHA256 (600 000 ітерацій + унікальна сіль) + подвійний ключ',
          server: 'Лише незворотний хеш для лічильника спроб; пароль не передається',
          lifecycle: 'Видаляється разом із записом нотатки',
        },
        {
          type: 'IP-адреса відвідувача',
          browser: '—',
          server: 'Ніколи не прив’язується до вмісту нотаток; лише тимчасовий хеш у Redis для анти-DDoS / анти-брутфорсу',
          lifecycle: 'Автоматичне стирання за коротким TTL (хвилини)',
        },
      ],

      s4Idx: '04 / ЧЕСНА МОДЕЛЬ ЗАГРОЗ',
      s4Title: 'Від чого ми захищаємо — і де чесні межі веб-додатка',
      s4Desc:
        'Справжня безпека починається з чесності. Ми не обіцяємо «магії» — нижче точні межі того, що гарантує криптографія, а що залежить від вашого пристрою.',
      protectsTitle: 'Математично та технічно захищено',
      protects: [
        'Витік бази даних або злом сервера: зловмисник отримає лише зашифровані контейнери v4 без ключів.',
        'Доступ адміністратора чи хостингу: навіть власник BurnNote технічно не може прочитати вашу нотатку.',
        'Перехоплення трафіку (публічний Wi-Fi / провайдер): подвійний захист TLS + клієнтський AES-256-GCM.',
        'Історія чатів (Telegram, Slack, Email): після прочитання посилання в переписці стає назавжди мертвим.',
        'Боти попереднього перегляду посилань: Shield Gate + Edge WAF не дають месенджерам спалити секрет.',
        'Аналіз довжини повідомлення та підбір паролів: CSPRNG-паддінг + PBKDF2-600k + розподілений rate-limit.',
      ],
      limitsTitle: 'Чесні обмеження (поза межами будь-якого сайту)',
      limits: [
        'Шкідливе ПЗ / кейлогер на вашому комп’ютері або телефоні: якщо ОС уже скомпрометована, браузер не ізолює екран.',
        'Зйомка екрана на камеру іншого телефону: жоден сайт не зупинить фізичну камеру — тому ми додали Hold-to-Peek, діагональний forensic-водяний знак та екстрену підміну Decoy (Ctrl+Shift+D).',
        'Шкідливі розширення браузера з повним доступом до сторінок: наш MutationObserver та анти-тампер WebCrypto ловлять більшість ін’єкцій, але для критичних ключів радимо чистий профіль / інкогніто.',
        'Передача посилання й пароля в одному чаті: для критичних секретів використовуйте режим Split-Key 2FA (посилання в один канал, ключ — в інший).',
      ],

      s5Idx: '05 / ПРОЗОРІСТЬ, РОЗКРИТТЯ ВРАЗЛИВОСТЕЙ ТА FAQ',
      canaryTitle: 'Заява про відсутність бекдорів (Zero-Backdoor & Warrant Canary)',
      canaryDate: 'Актуально станом на: листопад 2026',
      canaryBody:
        'BurnNote не містить прихованих ключів депонування (key escrow), не має майстер-ключа для розшифрування користувацьких нотаток і не передавав жодних відкритих секретів третім сторонам — ми технічно не здатні розшифрувати те, ключі від чого ніколи не потрапляють на наші сервери.',
      disclosureTitle: 'Знайшли проблему безпеки?',
      disclosureDesc:
        'Ми вітаємо відповідальне розкриття вразливостей (RFC 9116). Ознайомтеся з нашим security.txt або напишіть напряму на захищену пошту підтримки.',
      faqTitle: 'Відповіді на прямі запитання скептиків',
      faqs: [
        {
          q: 'Чи можуть розробники або адміни BurnNote прочитати мою нотатку?',
          a: 'Ні. Шифрування виконується у вашому браузері через нативний Web Crypto API ще до відправки даних. 256-бітний ключ додається лише в URL-фрагмент (#key=...), який браузер ніколи не надсилає на сервер. Адмін-панель фізично не містить перегляду вмісту нотаток.',
        },
        {
          q: 'Що станеться, якщо хакери вкрадуть всю вашу базу даних?',
          a: 'Вони отримають лише тимчасові, ще не прочитані шифротексти формату v4 (AES-256-GCM) із прихованою довжиною та без жодного ключа дешифрування. Вже прочитані нотатки на той момент повністю видалені з бази атомарним SQL DELETE.',
        },
        {
          q: 'Чому на сторінці оплати лише криптовалюта? Це не підозріло?',
          a: 'Навпаки — це зроблено заради вашої приватності. Ми не збираємо й не зберігаємо номери банківських карток, ПІБ чи білінг-адреси, і не робимо прихованих автосписань. Оплата проходить через сертифікований криптошлюз NOWPayments на 30 днів без автоматичного подовження.',
        },
        {
          q: 'А якщо Telegram або Slack зробить прев’ю посилання — нотатка згорить раніше за отримувача?',
          a: 'Ні. По-перше, Edge WAF блокує мутації від відомих ботів прев’ю (TelegramBot, Slackbot, WhatsApp, Discordbot). По-друге, нотатка ніколи не відкривається простим GET-запитом — отримувач має вручну натиснути кнопку «Розшифрувати та прочитати» на екрані Shield Gate.',
        },
        {
          q: 'Ви зберігаєте файли після того, як отримувач їх завантажив?',
          a: 'Ні. Файл шифрується бінарно (BNF4) ще на вашому пристрої. Після фінального перегляду/завантаження, натискання «Спалити зараз» або закриття вкладки зашифрований блоб негайно видаляється зі сховища. Додатково працює автоматичний cron-очищувач прострочених файлів.',
        },
        {
          q: 'Чому немає чужих бейджів «SOC2 / ISO 27001» чи 5-зіркових відгуків?',
          a: 'Тому що ми поважаємо ваш інтелект і не малюємо фейкових сертифікатів чи вигаданих відгуків. Замість маркетингових значків ми даємо математику, відкриту перевірку в DevTools, реальний RFC 9116 security.txt та живий крипто-тест прямо на цій сторінці.',
        },
      ],
    },
    en: {
      eyebrow: 'Trust & Verification Center · Zero-Knowledge',
      title: "Don't take our word for it — verify the math yourself",
      subtitle:
        'Any website can claim "military-grade encryption". Here you can test BurnNote’s actual production cryptography right in your browser, inspect the exact payload our server receives, and audit live security headers in real time.',
      ctaCreate: 'Create a secret note',
      ctaJumpSandbox: 'Test encryption live',

      s1Idx: '01 / LIVE ZERO-KNOWLEDGE PROOF',
      s1Title: 'Interactive Encryption Sandbox (0 bytes sent over network)',
      s1Desc:
        'Type any test secret below. Your browser executes the exact same encryptNote function (v4 AES-256-GCM + AAD + length-hiding padding) used on the homepage — 100% locally with zero network requests.',
      inputLabel: 'Test secret (stays strictly inside your browser RAM):',
      inputPlaceholder: 'Enter a sample password, .env variable, or PIN...',
      sampleBtn: 'Try another sample',
      reEncryptBtn: 'Re-encrypt with fresh key',
      browserColTitle: 'Stays ONLY in your browser',
      browserColBadge: '0% sent to server',
      serverColTitle: 'Exact payload BurnNote server receives',
      serverColBadge: 'Ciphertext only',
      plainLenLabel: 'Actual plaintext length:',
      paddedLenLabel: 'Padded bucket on server:',
      paddedHint:
        'Even your secret length is hidden with CSPRNG bucket padding — a 4-digit PIN and a 24-word seed phrase both look identical (512 B) on the wire and in our database.',
      keyLabel: '256-bit key (lives strictly in URL #key=... fragment):',
      keyHint:
        'Per RFC 3986, web browsers never transmit the URL #fragment to the server in HTTP requests.',
      fpLabel: 'Local SHA-256 verification fingerprint:',
      copyPayload: 'Copy JSON',
      copied: 'Copied',
      testsTitle: 'Test tamper & wrong-key resistance right now:',
      btnTamper: 'Flip 1 bit on server',
      btnWrongKey: 'Try random wrong key',
      btnValidKey: 'Decrypt with real key',
      tamperRejected:
        'REJECTED (AES-GCM Auth Tag / AAD mismatch). Even a single 1-bit modification on the server is cryptographically detected and blocked.',
      wrongKeyRejected:
        'REJECTED. Without the 256-bit #fragment key, database contents are mathematically indistinguishable from random noise.',
      validDecrypted: 'DECRYPTED locally in your browser. 100% integrity verified:',

      devtoolsTitle: 'How to independently verify us in DevTools (30 seconds)',
      devtoolsSteps: [
        'Open Browser DevTools (F12 or Cmd+Option+I) and switch to the Network tab.',
        'Go to the homepage and create a dummy note containing something obvious like "TEST_CHECK_123".',
        'Click the note creation POST request and inspect the Payload / Request Body.',
        'Verify with your own eyes: only "v4:..." ciphertext leaves your browser. Neither "TEST_CHECK_123" nor the #key= fragment ever crosses the network.',
      ],

      s2Idx: '02 / LIVE RUNTIME & SERVER SECURITY AUDIT',
      s2Title: 'Real-time cryptographic & HTTP header inspection',
      s2Desc:
        'No static marketing badges — this panel runs a live WebCrypto anti-tamper self-test in your browser and inspects the actual HTTP security headers returned by our server.',
      rerunAudit: 'Re-run live check',
      checking: 'Running live checks...',
      checkTls: 'Secure Transport Context (HTTPS / TLS)',
      checkWebCrypto: 'Native WebCrypto API & Anti-Tamper Guard (v4 Self-Test)',
      checkFrame: 'Top-Level Frame Isolation (Clickjacking Guard)',
      checkCookies: 'Third-party ad / tracking cookies in JS scope',
      checkCookiesOk: '0 cookies in document.cookie',
      checkCookiesNote: 'technical / browser cookies present',
      headersTitle: 'Live HTTP Security Headers inspected from /api/trust/status',
      headerPresent: 'ACTIVE',
      headerMissing: 'NOT PRESENT (local dev mode)',

      s3Idx: '03 / DATA TRANSPARENCY MATRIX',
      s3Title: 'What we never see vs. what exists temporarily',
      colData: 'Data Category',
      colBrowser: 'In Your Browser',
      colServer: 'On BurnNote Server',
      colLifecycle: 'When Destroyed',
      matrix: [
        {
          type: 'Note plaintext, passwords, .env',
          browser: 'Encrypted locally (AES-256-GCM v4 + AAD) & zeroized from RAM',
          server: 'Never received (0 bytes of plaintext)',
          lifecycle: 'Never exists on server',
        },
        {
          type: '256-bit key (#key=...)',
          browser: 'CSPRNG-generated, kept exclusively in URL #fragment',
          server: 'Never received (RFC 3986)',
          lifecycle: 'Cleared when tab closes',
        },
        {
          type: 'Sealed ciphertext (v4:...)',
          browser: 'Packed into length-hiding CSPRNG bucket (512B+)',
          server: 'Stored temporarily as opaque ciphertext row',
          lifecycle: 'Atomic SQL DELETE (FOR UPDATE) on read or TTL expiry',
        },
        {
          type: 'Attached files (Pro / Enterprise)',
          browser: 'Binary BNF4 encrypted before upload; filename also encrypted',
          server: 'Sealed .bin blob in private storage bucket only',
          lifecycle: 'Wiped immediately on final download, burn, or TTL expiry',
        },
        {
          type: 'Optional passphrase',
          browser: 'PBKDF2-SHA256 (600,000 iters + unique salt) + dual-key mixing',
          server: 'Irreversible hash only for attempt throttling; raw password never sent',
          lifecycle: 'Deleted alongside note record',
        },
        {
          type: 'Visitor IP address',
          browser: '—',
          server: 'Never stored with notes; ephemeral salted hash in Redis for anti-DDoS & rate limits only',
          lifecycle: 'Auto-expires in minutes',
        },
      ],

      s4Idx: '04 / HONEST THREAT MODEL',
      s4Title: 'What we protect against — and honest web boundaries',
      s4Desc:
        'Real trust comes from clarity, not hype. Here is exactly what our cryptography guarantees and what remains outside any web application’s control.',
      protectsTitle: 'Mathematically & technically protected',
      protects: [
        'Database breach or server compromise: an attacker only gets length-padded v4 ciphertexts with zero keys.',
        'Rogue admin or hosting provider access: even BurnNote operators cannot read your notes or files.',
        'Network / public Wi-Fi sniffing: protected by both HTTPS/TLS and client-side AES-256-GCM.',
        'Leaked chat logs (Slack, Telegram, Email): once read, the link in chat history is permanently dead.',
        'Link-preview bots accidentally burning secrets: Shield Gate + Edge WAF prevent automated previews from consuming notes.',
        'Traffic length-oracle & password brute-force: CSPRNG bucket padding + PBKDF2-600k + distributed rate limiting.',
      ],
      limitsTitle: 'Honest boundaries (outside any web app’s control)',
      limits: [
        'Keyloggers or malware already installed on your OS: if your device itself is compromised, no browser app can isolate it.',
        'Someone physically photographing your screen: no website can stop a phone camera — we mitigate this with Hold-to-Peek, a subtle forensic watermark, and Ctrl+Shift+D Decoy mode.',
        'Malicious browser extensions with full page access: our MutationObserver and WebCrypto anti-tamper guard catch common injections, but for ultra-critical secrets use a clean/private profile.',
        'Sending both link and password in the same compromised chat: use Two-Channel Split-Key 2FA to send the URL and 256-bit key separately.',
      ],

      s5Idx: '05 / TRANSPARENCY, DISCLOSURE & FAQ',
      canaryTitle: 'Zero-Backdoor Statement & Warrant Canary',
      canaryDate: 'Current as of: November 2026',
      canaryBody:
        'BurnNote contains no key escrow, no master decryption key, and no hidden backdoors. We have never disclosed user note contents to any third party — and by mathematical design we are technically incapable of decrypting notes whose keys never touch our servers.',
      disclosureTitle: 'Found a security vulnerability?',
      disclosureDesc:
        'We welcome responsible security disclosure (RFC 9116). Review our security.txt or reach our security & support mailbox directly.',
      faqTitle: 'Direct answers for skeptics',
      faqs: [
        {
          q: 'Can BurnNote developers or admins read my notes?',
          a: 'No. Encryption runs inside your browser via the native Web Crypto API before anything is transmitted. The 256-bit key lives only in the URL #fragment, which browsers never send to the server. Our admin console has zero access to plaintext.',
        },
        {
          q: 'What happens if hackers steal your entire database?',
          a: 'They only obtain temporary, unopened v4 AES-256-GCM ciphertexts with length-hiding padding and zero decryption keys. Already-read notes have already been permanently removed via atomic SQL DELETE.',
        },
        {
          q: 'Why is billing crypto-only? Is that safe?',
          a: 'It is designed for maximum privacy: we never collect or store bank cards, billing addresses, or recurring payment tokens, so there are zero surprise auto-renewals. Invoices are processed automatically via NOWPayments for 30 days.',
        },
        {
          q: 'Will Telegram, Slack, or Discord link previews accidentally burn my note?',
          a: 'No. Edge WAF blocks known preview bots on note mutations, and notes are never consumed on simple GET requests — the recipient must explicitly click "Decrypt & Read Note" on the Shield Gate screen.',
        },
        {
          q: 'Do you keep files after the recipient downloads them?',
          a: 'No. Files are encrypted into binary BNF4 blobs on your device before upload. Upon final download, "Burn Now", or tab close, the encrypted blob is wiped from private storage immediately, backed by automated expiration cleanup.',
        },
        {
          q: 'Why don’t you display fake "SOC2 / ISO" badges or 5-star testimonials?',
          a: 'Because fake trust signals destroy real trust. Instead of unverifiable marketing badges, we give you live client-side cryptographic verification, a 30-second DevTools audit guide, RFC 9116 security.txt, and radical honesty about our threat model.',
        },
      ],
    },
    pl: {
      eyebrow: 'Centrum Zaufania i Weryfikacji · Zero-Knowledge',
      title: 'Nie wierz nam na słowo — sprawdź matematykę samodzielnie',
      subtitle:
        'Każda strona może napisać „bezpieczne szyfrowanie”. Tutaj możesz przetestować prawdziwą kryptografię BurnNote bezpośrednio w swojej przeglądarce, zobaczyć dokładny pakiet wysyłany na serwer i sprawdzić nagłówki HTTP na żywo.',
      ctaCreate: 'Utwórz tajną notatkę',
      ctaJumpSandbox: 'Przetestuj szyfrowanie na żywo',

      s1Idx: '01 / DOWÓD ZERO-KNOWLEDGE NA ŻYWO',
      s1Title: 'Interaktywna piaskownica szyfrowania (0 bajtów w sieci)',
      s1Desc:
        'Wpisz dowolny tekst testowy poniżej. Przeglądarka uruchomi dokładnie tę samą funkcję encryptNote (v4 AES-256-GCM + AAD + ukrycie długości) — całkowicie lokalnie.',
      inputLabel: 'Testowy sekret (pozostaje wyłącznie w RAM przeglądarki):',
      inputPlaceholder: 'Wpisz testowe hasło, zmienną .env lub PIN...',
      sampleBtn: 'Inny przykład',
      reEncryptBtn: 'Zaszyfruj nowym kluczem',
      browserColTitle: 'Pozostaje TYLKO w Twojej przeglądarce',
      browserColBadge: '0% na serwer',
      serverColTitle: 'Dokładnie to, co otrzymuje serwer BurnNote',
      serverColBadge: 'Tylko szyfrogram',
      plainLenLabel: 'Rzeczywisty rozmiar tekstu:',
      paddedLenLabel: 'Wyrównany blok na serwerze:',
      paddedHint:
        'Nawet długość hasła lub PIN-u jest ukryta losowym paddingiem CSPRNG (512 B+).',
      keyLabel: '256-bitowy klucz (wyłącznie we fragmencie URL #key=...):',
      keyHint: 'Zgodnie z RFC 3986 przeglądarki nigdy nie wysyłają fragmentu # w żądaniach HTTP.',
      fpLabel: 'Lokalny odcisk SHA-256:',
      copyPayload: 'Kopiuj JSON',
      copied: 'Skopiowano',
      testsTitle: 'Sprawdź odporność na manipulację:',
      btnTamper: 'Zmień 1 bit na serwerze',
      btnWrongKey: 'Użyj błędnego klucza',
      btnValidKey: 'Odszyfruj właściwym kluczem',
      tamperRejected:
        'ODRZUCONO (błąd tagu AES-GCM / AAD). Nawet zmiana 1 bitu po stronie serwera zostaje natychmiast wykryta.',
      wrongKeyRejected:
        'ODRZUCONO. Bez 256-bitowego klucza z #fragment dane w bazie to nieczytelny szum.',
      validDecrypted: 'ODSZYFROWANO lokalnie w przeglądarce. Integralność 100%:',

      devtoolsTitle: 'Jak zweryfikować nas samodzielnie w DevTools (30 sekund)',
      devtoolsSteps: [
        'Otwórz DevTools (F12 lub Cmd+Option+I) i przejdź do zakładki Network.',
        'Utwórz testową notatkę na stronie głównej z tekstem np. „TEST_CHECK_123”.',
        'Kliknij żądanie POST tworzenia notatki i sprawdź Payload / Request Body.',
        'Przekonaj się osobiście: wysyłany jest wyłącznie szyfrogram „v4:...”. Ani tekst, ani #key= nigdy nie opuszczają przeglądarki.',
      ],

      s2Idx: '02 / AUDYT ŚRODOWISKA I SERWERA NA ŻYWO',
      s2Title: 'Diagnostyka kryptograficzna i nagłówki HTTP',
      s2Desc:
        'Panel uruchamia rzeczywisty autotest WebCrypto oraz sprawdza aktywne nagłówki bezpieczeństwa naszego serwera.',
      rerunAudit: 'Sprawdź ponownie',
      checking: 'Trwa sprawdzanie...',
      checkTls: 'Bezpieczne połączenie (HTTPS / Secure Context)',
      checkWebCrypto: 'Natywny WebCrypto API + ochrona przed modyfikacją (v4 Self-Test)',
      checkFrame: 'Izolacja ramki (ochrona przed Clickjackingiem)',
      checkCookies: 'Zewnętrzne ciasteczka śledzące w JS',
      checkCookiesOk: '0 ciasteczek w document.cookie',
      checkCookiesNote: 'obecne ciasteczka techniczne',
      headersTitle: 'Aktywne nagłówki HTTP z /api/trust/status',
      headerPresent: 'AKTYWNY',
      headerMissing: 'BRAK (tryb lokalny)',

      s3Idx: '03 / MACIERZ PRZEJRZYSTOŚCI DANYCH',
      s3Title: 'Czego nigdy nie widzimy, a co przechowujemy tymczasowo',
      colData: 'Rodzaj danych',
      colBrowser: 'W przeglądarce',
      colServer: 'Na serwerze BurnNote',
      colLifecycle: 'Kiedy znika',
      matrix: [
        {
          type: 'Treść notatki, hasła, .env',
          browser: 'Szyfrowane lokalnie (AES-256-GCM v4 + AAD) i zerowane z RAM',
          server: 'Nigdy nie trafia na serwer (0 bajtów)',
          lifecycle: 'Nie istnieje na serwerze',
        },
        {
          type: 'Klucz 256-bit (#key=...)',
          browser: 'Generowany przez CSPRNG, tylko we fragmencie URL',
          server: 'Nigdy nie trafia na serwer (RFC 3986)',
          lifecycle: 'Znika po zamknięciu karty',
        },
        {
          type: 'Szyfrogram (v4:...)',
          browser: 'Z paddingiem ukrywającym długość (512B+)',
          server: 'Tymczasowo w bazie jako nieczytelny ciąg',
          lifecycle: 'Atomowy SQL DELETE po odczycie lub TTL',
        },
        {
          type: 'Pliki (Pro / Enterprise)',
          browser: 'Szyfrowane binarnie (BNF4) przed wysłaniem',
          server: 'Tylko zaszyfrowany plik .bin w prywatnym zasobniku',
          lifecycle: 'Usuwany natychmiast po pobraniu lub wygaśnięciu',
        },
        {
          type: 'Opcjonalne hasło',
          browser: 'PBKDF2-SHA256 (600 000 iteracji + unikalna sól)',
          server: 'Tylko nieodwracalny hash do limitu prób',
          lifecycle: 'Usuwane razem z notatką',
        },
        {
          type: 'Adres IP',
          browser: '—',
          server: 'Nigdy nie łączony z treścią; wyłącznie krótki hash w Redis (anty-DDoS)',
          lifecycle: 'Wygasa automatycznie po kilku minutach',
        },
      ],

      s4Idx: '04 / UCZCIWY MODEL ZAGROŻEŃ',
      s4Title: 'Przed czym chronimy — i uczciwe granice aplikacji webowej',
      s4Desc: 'Prawdziwe zaufanie buduje się uczciwością, nie marketingiem.',
      protectsTitle: 'Chronione matematycznie i technicznie',
      protects: [
        'Wyciek bazy danych lub przejęcie serwera — brak kluczy oznacza brak dostępu do treści.',
        'Administratorzy i dostawca hostingu — technicznie nie możemy odczytać Twoich notatek.',
        'Podsłuch sieci / publiczne Wi-Fi — podwójna warstwa TLS + AES-256-GCM.',
        'Wyciek historii czatów (Slack/Telegram/Email) — link po odczycie jest martwy.',
        'Boty podglądu linków — Shield Gate i Edge WAF chronią przed przypadkowym spaleniem.',
        'Analiza długości i brute-force — padding CSPRNG + PBKDF2-600k + limity prób.',
      ],
      limitsTitle: 'Uczciwe granice (poza kontrolą przeglądarki)',
      limits: [
        'Złośliwe oprogramowanie / keylogger na systemie operacyjnym użytkownika.',
        'Zdjęcie ekranu aparatem telefonu — ograniczamy to trybem Hold-to-Peek, znakiem wodnym i trybem Decoy (Ctrl+Shift+D).',
        'Złośliwe rozszerzenia przeglądarki — dla krytycznych kluczy zalecamy czysty profil lub tryb incognito.',
        'Wysłanie linku i hasła w tym samym czacie — użyj trybu Split-Key 2FA (dwa osobne kanały).',
      ],

      s5Idx: '05 / PRZEJRZYSTOŚĆ I FAQ',
      canaryTitle: 'Oświadczenie Zero-Backdoor i Warrant Canary',
      canaryDate: 'Aktualne na: listopad 2026',
      canaryBody:
        'BurnNote nie posiada backdoorów, mechanizmu key escrow ani klucza głównego. Technicznie nie jesteśmy w stanie odszyfrować notatek użytkowników, ponieważ klucze nigdy nie opuszczają przeglądarki.',
      disclosureTitle: 'Znalazłeś lukę bezpieczeństwa?',
      disclosureDesc:
        'Zachęcamy do odpowiedzialnego zgłaszania (RFC 9116). Sprawdź security.txt lub napisz bezpośrednio do wsparcia.',
      faqTitle: 'Odpowiedzi na najczęstsze pytania',
      faqs: [
        {
          q: 'Czy twórcy BurnNote mogą przeczytać moją notatkę?',
          a: 'Nie. Szyfrowanie odbywa się w przeglądarce przez Web Crypto API, a klucz pozostaje w #key=... i nigdy nie jest wysyłany na serwer.',
        },
        {
          q: 'Co się stanie, jeśli ktoś wykradnie bazę danych?',
          a: 'Zdobędzie jedynie nieczytelne, nieotwarte jeszcze szyfrogramy v4 bez kluczy. Przeczytane notatki są już trwale usunięte przez SQL DELETE.',
        },
        {
          q: 'Dlaczego płatność jest wyłącznie w kryptowalutach?',
          a: 'Dla Twojej prywatności — nie przechowujemy kart płatniczych ani danych adresowych i nigdy nie pobieramy automatycznych opłat cyklicznych.',
        },
        {
          q: 'Czy podgląd linku w Telegramie lub Slacku spali notatkę?',
          a: 'Nie. Boty są blokowane przez Edge WAF, a odszyfrowanie wymaga ręcznego kliknięcia na ekranie Shield Gate.',
        },
      ],
    },
    de: {
      eyebrow: 'Trust- & Verifizierungszentrum · Zero-Knowledge',
      title: 'Vertrauen Sie nicht unseren Worten — prüfen Sie die Mathematik selbst',
      subtitle:
        'Jede Website kann „sichere Verschlüsselung“ versprechen. Hier können Sie die echte BurnNote-Kryptografie direkt im Browser testen, die exakte Server-Nutzlast prüfen und Live-HTTP-Sicherheitsheader einsehen.',
      ctaCreate: 'Geheime Notiz erstellen',
      ctaJumpSandbox: 'Verschlüsselung live testen',

      s1Idx: '01 / LIVE ZERO-KNOWLEDGE-BEWEIS',
      s1Title: 'Interaktive Verschlüsselungs-Sandbox (0 Bytes ans Netzwerk)',
      s1Desc:
        'Geben Sie unten einen beliebigen Testtext ein. Ihr Browser führt lokal dieselbe encryptNote-Funktion (v4 AES-256-GCM + AAD + Längen-Padding) aus — ganz ohne Serveranfrage.',
      inputLabel: 'Test-Geheimnis (bleibt ausschließlich im Browser-RAM):',
      inputPlaceholder: 'Test-Passwort, .env-Variable oder PIN eingeben...',
      sampleBtn: 'Anderes Beispiel',
      reEncryptBtn: 'Mit neuem Schlüssel verschlüsseln',
      browserColTitle: 'Bleibt NUR in Ihrem Browser',
      browserColBadge: '0% an den Server',
      serverColTitle: 'Exakte Daten, die der BurnNote-Server erhält',
      serverColBadge: 'Nur Chiffretext',
      plainLenLabel: 'Echte Klartextlänge:',
      paddedLenLabel: 'Gepaddeter Bucket am Server:',
      paddedHint:
        'Selbst die Länge Ihres Geheimnisses wird durch CSPRNG-Padding (512 B+) verborgen.',
      keyLabel: '256-Bit-Schlüssel (nur im URL-Fragment #key=...):',
      keyHint: 'Gemäß RFC 3986 senden Browser das URL-Fragment (#) niemals in HTTP-Anfragen an den Server.',
      fpLabel: 'Lokaler SHA-256-Prüfcode:',
      copyPayload: 'JSON kopieren',
      copied: 'Kopiert',
      testsTitle: 'Manipulationsschutz jetzt live testen:',
      btnTamper: '1 Bit am Server verändern',
      btnWrongKey: 'Falschen Schlüssel testen',
      btnValidKey: 'Mit echtem Schlüssel entschlüsseln',
      tamperRejected:
        'ABGELEHNT (AES-GCM Auth-Tag / AAD-Fehler). Selbst eine 1-Bit-Änderung am Server wird sofort erkannt.',
      wrongKeyRejected:
        'ABGELEHNT. Ohne den 256-Bit-Schlüssel aus #fragment sind Datenbankinhalte unlesbares Rauschen.',
      validDecrypted: 'LOKAL ENTSCHLÜSSELT. 100% Integrität bestätigt:',

      devtoolsTitle: 'In 30 Sekunden unabhängig in den DevTools prüfen',
      devtoolsSteps: [
        'Öffnen Sie die Browser-DevTools (F12 oder Cmd+Option+I) und wechseln Sie zu Network.',
        'Erstellen Sie auf der Startseite eine Testnotiz mit z. B. „TEST_CHECK_123“.',
        'Klicken Sie auf die POST-Anfrage und prüfen Sie den Request-Body (Payload).',
        'Sehen Sie selbst: Nur „v4:...“ verlässt den Browser. Weder Klartext noch #key= werden übertragen.',
      ],

      s2Idx: '02 / LIVE-BROWSER- & SERVER-AUDIT',
      s2Title: 'Echtzeit-Prüfung von Kryptografie & HTTP-Headern',
      s2Desc:
        'Dieses Modul führt einen echten WebCrypto-Selbsttest durch und liest die Live-Sicherheitsheader unseres Servers aus.',
      rerunAudit: 'Erneut prüfen',
      checking: 'Prüfung läuft...',
      checkTls: 'Sicherer Kontext (HTTPS / TLS)',
      checkWebCrypto: 'Nativer WebCrypto API Anti-Tamper-Test (v4 Self-Test)',
      checkFrame: 'Frame-Isolation (Clickjacking-Schutz)',
      checkCookies: 'Drittanbieter-Tracking-Cookies im JS-Kontext',
      checkCookiesOk: '0 Cookies in document.cookie',
      checkCookiesNote: 'technische Cookies vorhanden',
      headersTitle: 'Live-HTTP-Sicherheitsheader von /api/trust/status',
      headerPresent: 'AKTIV',
      headerMissing: 'NICHT GESETZT (lokaler Dev-Modus)',

      s3Idx: '03 / DATENTRANSPARENZ-MATRIX',
      s3Title: 'Was wir niemals sehen vs. was temporär gespeichert wird',
      colData: 'Datentyp',
      colBrowser: 'In Ihrem Browser',
      colServer: 'Auf dem BurnNote-Server',
      colLifecycle: 'Wann gelöscht',
      matrix: [
        {
          type: 'Notiz-Klartext, Passwörter, .env',
          browser: 'Lokal verschlüsselt (AES-256-GCM v4 + AAD) & im RAM genullt',
          server: 'Niemals empfangen (0 Bytes)',
          lifecycle: 'Existiert nie auf dem Server',
        },
        {
          type: '256-Bit-Schlüssel (#key=...)',
          browser: 'Per CSPRNG erzeugt, nur im URL-#Fragment',
          server: 'Niemals empfangen (RFC 3986)',
          lifecycle: 'Wird beim Schließen des Tabs gelöscht',
        },
        {
          type: 'Chiffretext (v4:...)',
          browser: 'Mit längenverbergendem CSPRNG-Padding (512B+)',
          server: 'Temporär als unlesbarer Eintrag in der DB',
          lifecycle: 'Atomares SQL DELETE beim Lesen oder nach TTL',
        },
        {
          type: 'Dateien (Pro / Enterprise)',
          browser: 'Binär als BNF4 vor dem Upload verschlüsselt',
          server: 'Nur verschlüsselter .bin-Blob im privaten Bucket',
          lifecycle: 'Sofortige Löschung nach Download, Burn oder TTL',
        },
        {
          type: 'Optionales Passwort',
          browser: 'PBKDF2-SHA256 (600.000 Iterationen + Salt)',
          server: 'Nur nicht umkehrbarer Hash für Versuchslimit',
          lifecycle: 'Wird zusammen mit der Notiz gelöscht',
        },
        {
          type: 'IP-Adresse',
          browser: '—',
          server: 'Nie mit Notizen verknüpft; nur kurzlebiger Redis-Hash gegen DDoS',
          lifecycle: 'Läuft nach wenigen Minuten ab',
        },
      ],

      s4Idx: '04 / EHRLICHES BEDROHUNGSMODELL',
      s4Title: 'Wovor wir schützen — und ehrliche Grenzen einer Web-App',
      s4Desc: 'Echtes Vertrauen entsteht durch Transparenz statt Marketing-Floskeln.',
      protectsTitle: 'Mathematisch & technisch geschützt',
      protects: [
        'Datenbankleck oder Server-Kompromittierung: Ohne Schlüssel bleiben nur unlesbare v4-Daten.',
        'Administratoren & Hosting-Anbieter: Selbst Betreiber können keine Notizen entschlüsseln.',
        'Netzwerk-/WLAN-Abhören: Doppelt geschützt durch TLS und clientseitiges AES-256-GCM.',
        'Chat-Verläufe (Slack, Telegram, E-Mail): Nach dem Lesen ist der Link dauerhaft ungültig.',
        'Link-Vorschau-Bots: Shield Gate + Edge WAF verhindern versehentliches Verbrennen.',
        'Längenanalyse & Brute-Force: CSPRNG-Padding + PBKDF2-600k + verteiltes Rate-Limiting.',
      ],
      limitsTitle: 'Ehrliche Grenzen (außerhalb jeder Web-App)',
      limits: [
        'Keylogger oder Malware auf Ihrem Betriebssystem.',
        'Abfotografieren des Bildschirms — gemildert durch Hold-to-Peek, Wasserzeichen & Decoy-Modus (Ctrl+Shift+D).',
        'Bösartige Browser-Erweiterungen — für kritische Schlüssel empfehlen wir ein sauberes Profil.',
        'Link und Passwort im selben Chat — nutzen Sie Split-Key 2FA über zwei Kanäle.',
      ],

      s5Idx: '05 / TRANSPARENZ & FAQ',
      canaryTitle: 'Zero-Backdoor-Erklärung & Warrant Canary',
      canaryDate: 'Stand: November 2026',
      canaryBody:
        'BurnNote enthält kein Key Escrow, keinen Generalschlüssel und keine Hintertüren. Wir sind technisch nicht in der Lage, Benutzerinhalte zu entschlüsseln, da Schlüssel unsere Server niemals erreichen.',
      disclosureTitle: 'Sicherheitslücke gefunden?',
      disclosureDesc:
        'Wir begrüßen verantwortungsvolle Meldungen (RFC 9116). Prüfen Sie unsere security.txt oder schreiben Sie direkt an den Support.',
      faqTitle: 'Direkte Antworten für Skeptiker',
      faqs: [
        {
          q: 'Können BurnNote-Entwickler oder Admins meine Notiz lesen?',
          a: 'Nein. Die Verschlüsselung erfolgt lokal über die Web Crypto API; der Schlüssel bleibt im #key=-Fragment und erreicht niemals den Server.',
        },
        {
          q: 'Was passiert bei einem Diebstahl der Datenbank?',
          a: 'Angreifer erhalten nur ungeöffnete v4-Chiffretexte ohne Schlüssel. Gelesene Notizen sind bereits per atomarem SQL DELETE gelöscht.',
        },
        {
          q: 'Warum gibt es nur Krypto-Zahlungen?',
          a: 'Für maximale Privatsphäre: keine gespeicherten Kreditkarten, keine Adressdaten und keine automatischen Abo-Abbuchungen.',
        },
        {
          q: 'Verbrennen Link-Vorschauen in Telegram oder Slack meine Notiz?',
          a: 'Nein. Edge WAF blockiert Vorschau-Bots und die Entschlüsselung erfordert einen manuellen Klick im Shield Gate.',
        },
      ],
    },
  }[lang];

  const sampleSecrets = [
    'DATABASE_URL=postgres://app:s3cr3t_9xK2@db.internal:5432/prod',
    'STRIPE_SECRET_KEY=sk_live_demo_4eC39HqLyjWDarjtT1zdp7dc',
    'PIN: 4928',
  ];

  const [sampleIndex, setSampleIndex] = useState(0);
  const [sandboxInput, setSandboxInput] = useState(sampleSecrets[0]);
  const [proof, setProof] = useState<SandboxProof | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [tamperResult, setTamperResult] = useState<TamperTestResult | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedVerifier, setCopiedVerifier] = useState(false);
  const [showVerifierCode, setShowVerifierCode] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  const [audit, setAudit] = useState<LiveAuditState>({
    running: true,
    checkedAt: null,
    durationMs: null,
    secureContext: false,
    frameIsolated: true,
    webCryptoIntact: false,
    webCryptoReason: null,
    jsTrackingCookiesCount: 0,
    serverStatus: 'checking',
    headers: [],
  });

  const runSandboxEncryption = useCallback(async (plain: string) => {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return;
    setSandboxBusy(true);
    setTamperResult(null);
    try {
      const t0 = performance.now();
      const plainBytes = new TextEncoder().encode(plain).byteLength;
      const { ciphertext, encryptionKey } = await encryptNote(plain);
      const fingerprint = await computeNoteFingerprint('demo-local-note', encryptionKey);
      const durationMs = Math.max(0.1, Number((performance.now() - t0).toFixed(1)));
      setProof({
        plaintext: plain,
        plainBytes,
        ciphertext,
        paddedBucketBytes: computeDisplayBucketSize(plainBytes),
        encryptionKey,
        fingerprint,
        durationMs,
      });
    } catch {
      setProof(null);
    } finally {
      setSandboxBusy(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      runSandboxEncryption(sandboxInput || ' ');
    }, 180);
    return () => clearTimeout(timer);
  }, [sandboxInput, runSandboxEncryption]);

  const runLiveAudit = useCallback(async () => {
    if (typeof window === 'undefined') return;
    setAudit((prev) => ({ ...prev, running: true, serverStatus: 'checking' }));
    const t0 = performance.now();

    const secureContext = Boolean(window.isSecureContext);
    let frameIsolated = true;
    try {
      frameIsolated = window.top === window.self;
    } catch {
      frameIsolated = false;
    }

    const rawCookies = typeof document !== 'undefined' ? document.cookie.trim() : '';
    const jsTrackingCookiesCount = rawCookies
      ? rawCookies.split(';').filter((item) => item.trim().length > 0).length
      : 0;

    const cryptoRes = await verifyWebCryptoIntegrity(true).catch(() => ({
      intact: false,
      reason: 'WebCrypto verification failed',
    }));

    let serverStatus: 'operational' | 'error' = 'error';
    const headers: HeaderAuditItem[] = [];
    try {
      const res = await fetch('/api/trust/status', {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        serverStatus = 'operational';
      }
      for (const hName of INSPECTED_HEADERS) {
        const val = res.headers.get(hName);
        headers.push({
          name: hName,
          present: Boolean(val),
          value: val || '',
        });
      }
    } catch {
      for (const hName of INSPECTED_HEADERS) {
        headers.push({ name: hName, present: false, value: '' });
      }
    }

    const durationMs = Math.max(1, Math.round(performance.now() - t0));
    setAudit({
      running: false,
      checkedAt: new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      durationMs,
      secureContext,
      frameIsolated,
      webCryptoIntact: Boolean(cryptoRes.intact),
      webCryptoReason: cryptoRes.reason || null,
      jsTrackingCookiesCount,
      serverStatus,
      headers,
    });
  }, [lang]);

  useEffect(() => {
    runLiveAudit();
  }, [runLiveAudit]);

  const handleTamperBitTest = async () => {
    if (!proof) return;
    const parts = proof.ciphertext.split(':');
    if (parts.length !== 3) return;
    const cipherPart = parts[2];
    const flipIdx = Math.min(12, Math.max(0, cipherPart.length - 4));
    const origChar = cipherPart[flipIdx];
    const flippedChar = origChar === 'A' ? 'B' : 'A';
    const tampered = `${parts[0]}:${parts[1]}:${cipherPart.slice(0, flipIdx)}${flippedChar}${cipherPart.slice(flipIdx + 1)}`;

    try {
      await decryptNote(tampered, proof.encryptionKey);
      setTamperResult({
        kind: 'tamper',
        status: 'decrypted',
        detail: 'Unexpectedly decrypted tampered payload.',
      });
    } catch {
      setTamperResult({
        kind: 'tamper',
        status: 'rejected',
        detail: c.tamperRejected,
      });
    }
  };

  const handleWrongKeyTest = async () => {
    if (!proof) return;
    try {
      const wrongKey = await generateMasterKey();
      await decryptNote(proof.ciphertext, wrongKey);
      setTamperResult({
        kind: 'wrong_key',
        status: 'decrypted',
        detail: 'Unexpectedly decrypted with wrong key.',
      });
    } catch {
      setTamperResult({
        kind: 'wrong_key',
        status: 'rejected',
        detail: c.wrongKeyRejected,
      });
    }
  };

  const handleValidDecryptTest = async () => {
    if (!proof) return;
    try {
      const decrypted = await decryptNote(proof.ciphertext, proof.encryptionKey);
      setTamperResult({
        kind: 'valid',
        status: 'decrypted',
        detail: `${c.validDecrypted} "${decrypted.slice(0, 120)}${decrypted.length > 120 ? '…' : ''}"`,
      });
    } catch {
      setTamperResult({
        kind: 'valid',
        status: 'rejected',
        detail: 'Decryption failed.',
      });
    }
  };

  const serverJsonPreview = proof
    ? JSON.stringify(
        {
          ciphertext:
            proof.ciphertext.length > 140
              ? `${proof.ciphertext.slice(0, 116)}…${proof.ciphertext.slice(-16)}`
              : proof.ciphertext,
          maxViews: 1,
          expiresInHours: 24,
          decryptionKey: 'NEVER_TRANSMITTED',
        },
        null,
        2
      )
    : '';

  const handleCopyPayload = async () => {
    if (!proof) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(
          {
            ciphertext: proof.ciphertext,
            maxViews: 1,
            expiresInHours: 24,
          },
          null,
          2
        )
      );
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
    } catch {}
  };

  // Pure standalone standard WebCrypto snippet (0 BurnNote dependencies) so any developer
  // can paste it into DevTools Console and independently decrypt the live sandbox ciphertext.
  const standaloneVerifierCode = proof
    ? `// Pure standard WebCrypto verifier (0 BurnNote code) — paste into DevTools Console
(async () => {
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const [, ivB64, ctB64] = ${JSON.stringify(proof.ciphertext)}.split(':');
  const key = await crypto.subtle.importKey('raw', b64(${JSON.stringify(proof.encryptionKey)}), 'AES-GCM', false, ['decrypt']);
  const frame = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64(ivB64), additionalData: new TextEncoder().encode('burnnote:v4:note:zk-envelope') },
    key,
    b64(ctB64)
  ));
  const len = new DataView(frame.buffer).getUint32(0, false);
  console.log('Verified plaintext:', new TextDecoder().decode(frame.subarray(4, 4 + len)));
})();`
    : '';

  const handleCopyVerifier = async () => {
    if (!standaloneVerifierCode) return;
    try {
      await navigator.clipboard.writeText(standaloneVerifierCode);
      setCopiedVerifier(true);
      setTimeout(() => setCopiedVerifier(false), 2000);
    } catch {}
  };

  return (
    <div className="max-w-4xl mx-auto space-y-12 sm:space-y-16 pb-8">
      {/* Editorial Hero */}
      <section className="space-y-4 pt-1">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] uppercase text-[var(--color-text-tertiary)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-success)] shrink-0" />
          <span>{c.eyebrow}</span>
        </div>

        <h1 className="text-2xl sm:text-[36px] font-semibold tracking-[-0.03em] text-[var(--color-text-primary)] leading-[1.15] max-w-2xl">
          {c.title}
        </h1>

        <p className="text-sm sm:text-[15px] text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
          {c.subtitle}
        </p>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <a href="#sandbox" className="astryx-btn-primary h-9 px-4 text-xs">
            <Terminal className="w-3.5 h-3.5" />
            <span>{c.ctaJumpSandbox}</span>
          </a>
          <Link href="/" className="astryx-btn-secondary h-9 px-4 text-xs">
            <span>{c.ctaCreate}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* SECTION 01: INTERACTIVE ZERO-KNOWLEDGE PROOF SANDBOX */}
      <section id="sandbox" className="scroll-mt-20 space-y-5">
        <div className="space-y-1.5">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {c.s1Idx}
          </span>
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {c.s1Title}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
            {c.s1Desc}
          </p>
        </div>

        <div className="astryx-surface p-4 sm:p-6 space-y-5">
          {/* Live Offline-Proof Banner */}
          <div
            className={`px-3.5 py-2.5 rounded-[var(--radius-element)] text-xs flex flex-wrap items-center justify-between gap-2 ${
              isOffline
                ? 'astryx-badge-success'
                : 'bg-[var(--color-background-subtle)] border border-[var(--color-border)] text-[var(--color-text-secondary)]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isOffline
                  ? lang === 'uk'
                    ? 'Офлайн-режим підтверджено ✓ — шифрування працює навіть без інтернету (0% участі сервера).'
                    : lang === 'pl'
                    ? 'Tryb offline potwierdzony ✓ — szyfrowanie działa nawet bez internetu (0% udziału serwera).'
                    : lang === 'de'
                    ? 'Offline-Modus bestätigt ✓ — Verschlüsselung funktioniert komplett ohne Internet.'
                    : 'Offline Mode Verified ✓ — encryption still works with zero internet connection.'
                  : lang === 'uk'
                  ? 'Хочете абсолютний доказ? Вимкніть Wi-Fi або увімкніть «Offline» у DevTools і змініть текст нижче — шифрування продовжить працювати локально.'
                  : lang === 'pl'
                  ? 'Chcesz absolutnego dowodu? Wyłącz Wi-Fi lub włącz tryb Offline w DevTools i wpisz tekst — szyfrowanie nadal będzie działać lokalnie.'
                  : lang === 'de'
                  ? 'Ultimativer Test: Deaktivieren Sie WLAN oder stellen Sie DevTools auf „Offline“ — die Verschlüsselung läuft lokal weiter.'
                  : 'Want ultimate proof? Turn off Wi-Fi or toggle Offline in DevTools and edit the text below — encryption keeps running 100% locally.'}
              </span>
            </span>
            <span className="font-mono text-[10px] uppercase shrink-0">
              {isOffline ? 'OFFLINE VERIFIED' : 'LOCAL ONLY · 0 B SENT'}
            </span>
          </div>

          {/* Input Control */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="zk-sandbox-input"
                className="text-xs font-medium text-[var(--color-text-primary)]"
              >
                {c.inputLabel}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextIdx = (sampleIndex + 1) % sampleSecrets.length;
                    setSampleIndex(nextIdx);
                    setSandboxInput(sampleSecrets[nextIdx]);
                  }}
                  className="astryx-btn-secondary h-7 px-2.5 text-[11px]"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{c.sampleBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={sandboxBusy}
                  onClick={() => runSandboxEncryption(sandboxInput || ' ')}
                  className="astryx-btn-secondary h-7 px-2.5 text-[11px] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${sandboxBusy ? 'animate-spin' : ''}`} />
                  <span>{c.reEncryptBtn}</span>
                </button>
              </div>
            </div>

            <input
              id="zk-sandbox-input"
              type="text"
              value={sandboxInput}
              onChange={(e) => setSandboxInput(e.target.value)}
              placeholder={c.inputPlaceholder}
              spellCheck={false}
              autoComplete="off"
              className="astryx-input w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono"
            />
          </div>

          {/* Side-by-Side Split Reality */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Browser Only */}
            <div className="astryx-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--color-success)]" />
                  <span>{c.browserColTitle}</span>
                </div>
                <span className="astryx-badge-success px-2 py-0.5 text-[10px] font-mono">
                  {c.browserColBadge}
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <span className="block text-[11px] text-[var(--color-text-tertiary)] mb-1">
                    {c.keyLabel}
                  </span>
                  <div className="p-2.5 rounded-[var(--radius-inner)] bg-[var(--color-background-code)] border border-[var(--color-border)] font-mono text-[11px] break-all text-[var(--color-text-primary)]">
                    #key={proof?.encryptionKey || '…'}
                  </div>
                  <p className="text-[11px] text-[var(--color-text-tertiary)] mt-1 leading-relaxed">
                    {c.keyHint}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--color-border)] text-[11px]">
                  <span className="text-[var(--color-text-secondary)]">{c.plainLenLabel}</span>
                  <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                    {proof ? `${proof.plainBytes} B` : '…'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[var(--color-text-secondary)]">{c.fpLabel}</span>
                  <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                    {proof?.fingerprint || '…'}
                  </span>
                </div>
              </div>
            </div>

            {/* Server Receives */}
            <div className="astryx-panel p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-border)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
                  <ServerOff className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  <span>{c.serverColTitle}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  {copiedPayload ? <Check className="w-3 h-3 text-[var(--color-success)]" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPayload ? c.copied : c.copyPayload}</span>
                </button>
              </div>

              <pre className="p-2.5 rounded-[var(--radius-inner)] bg-[var(--color-background-code)] border border-[var(--color-border)] font-mono text-[11px] text-[var(--color-text-primary)] overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
                {serverJsonPreview || '…'}
              </pre>

              <div className="space-y-1.5 pt-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--color-text-secondary)]">{c.paddedLenLabel}</span>
                  <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                    {proof ? `${proof.paddedBucketBytes} B (v4 AES-256-GCM · ${proof.durationMs}ms)` : '…'}
                  </span>
                </div>
                <p className="text-[var(--color-text-tertiary)] leading-relaxed">{c.paddedHint}</p>
              </div>
            </div>
          </div>

          {/* Interactive Cryptographic Challenge Buttons */}
          <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs font-medium text-[var(--color-text-primary)]">
                {c.testsTitle}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTamperBitTest}
                  disabled={!proof}
                  className="astryx-btn-secondary h-8 px-3 text-xs disabled:opacity-50"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-error)]" />
                  <span>{c.btnTamper}</span>
                </button>
                <button
                  type="button"
                  onClick={handleWrongKeyTest}
                  disabled={!proof}
                  className="astryx-btn-secondary h-8 px-3 text-xs disabled:opacity-50"
                >
                  <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
                  <span>{c.btnWrongKey}</span>
                </button>
                <button
                  type="button"
                  onClick={handleValidDecryptTest}
                  disabled={!proof}
                  className="astryx-btn-secondary h-8 px-3 text-xs disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--color-success)]" />
                  <span>{c.btnValidKey}</span>
                </button>
              </div>
            </div>

            {tamperResult && (
              <div
                className={`p-3 rounded-[var(--radius-element)] text-xs flex items-start gap-2.5 leading-relaxed ${
                  tamperResult.kind === 'valid' && tamperResult.status === 'decrypted'
                    ? 'astryx-badge-success'
                    : tamperResult.status === 'rejected'
                    ? 'astryx-badge-success'
                    : 'astryx-badge-danger'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-mono text-[11px] break-all">{tamperResult.detail}</span>
              </div>
            )}
          </div>

          {/* 30-Second Independent DevTools Audit Guide */}
          <div className="astryx-panel p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)]">
              <FileCode2 className="w-4 h-4 text-[var(--color-text-secondary)]" />
              <span>{c.devtoolsTitle}</span>
            </div>
            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[var(--color-text-secondary)]">
              {c.devtoolsSteps.map((step, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 p-2.5 rounded-[var(--radius-inner)] bg-[var(--color-background-surface)] border border-[var(--color-border)] leading-relaxed"
                >
                  <span className="font-mono text-[11px] font-semibold text-[var(--color-text-primary)] shrink-0">
                    0{i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Independent Pure Native WebCrypto Console Verifier (0 BurnNote dependencies) */}
          <div className="astryx-panel p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowVerifierCode((v) => !v)}
                aria-expanded={showVerifierCode}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-text-primary)] text-left"
              >
                <Code2 className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
                <span>
                  {lang === 'uk'
                    ? 'Незалежний код перевірки на чистому WebCrypto (без коду BurnNote)'
                    : lang === 'pl'
                    ? 'Niezależny weryfikator w czystym WebCrypto (bez kodu BurnNote)'
                    : lang === 'de'
                    ? 'Unabhängiger Standard-WebCrypto-Prüfcode (ohne BurnNote-Code)'
                    : 'Independent vanilla WebCrypto verifier (zero BurnNote code)'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[var(--color-text-tertiary)] transition-transform ${
                    showVerifierCode ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <button
                type="button"
                disabled={!proof}
                onClick={handleCopyVerifier}
                className="astryx-btn-secondary h-7 px-2.5 text-[11px] disabled:opacity-50"
              >
                {copiedVerifier ? (
                  <>
                    <Check className="w-3 h-3 text-[var(--color-success)]" />
                    <span>{c.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>
                      {lang === 'uk'
                        ? 'Копіювати для Console'
                        : lang === 'pl'
                        ? 'Kopiuj do Console'
                        : lang === 'de'
                        ? 'Für Konsole kopieren'
                        : 'Copy for DevTools Console'}
                    </span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
              {lang === 'uk'
                ? 'Не довіряєте навіть нашій кнопці розшифрування? Скопіюйте 12 рядків стандартного браузерного WebCrypto, вставте в DevTools → Console і переконайтеся, що шифротекст вище розшифровується чистим AES-256-GCM без жодної нашої бібліотеки.'
                : lang === 'pl'
                ? 'Nie ufasz nawet naszemu przyciskowi odszyfrowania? Wklej ten 12-linijkowy kod czystego WebCrypto do DevTools → Console i zweryfikuj standardowy AES-256-GCM niezależnie.'
                : lang === 'de'
                ? 'Fügen Sie diese 12 Zeilen Standard-WebCrypto in DevTools → Console ein, um den obigen Chiffretext komplett ohne BurnNote-Code zu entschlüsseln.'
                : 'Do not even trust our decrypt button? Paste these 12 lines of pure browser WebCrypto into DevTools → Console to independently decrypt the live ciphertext above using standard AES-256-GCM.'}
            </p>

            {showVerifierCode && (
              <pre className="p-3 rounded-[var(--radius-inner)] bg-[var(--color-background-code)] border border-[var(--color-border)] font-mono text-[11px] text-[var(--color-text-primary)] overflow-x-auto leading-relaxed">
                {standaloneVerifierCode}
              </pre>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 02: LIVE BROWSER & SERVER SECURITY AUDIT */}
      <section id="audit" className="scroll-mt-20 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
              {c.s2Idx}
            </span>
            <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
              {c.s2Title}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
              {c.s2Desc}
            </p>
          </div>

          <button
            type="button"
            onClick={runLiveAudit}
            disabled={audit.running}
            className="astryx-btn-secondary h-8 px-3 text-xs shrink-0 self-start sm:self-auto disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${audit.running ? 'animate-spin' : ''}`} />
            <span>{c.rerunAudit}</span>
          </button>
        </div>

        <div className="astryx-surface p-4 sm:p-6 space-y-5">
          {/* Core 4 Live Checks */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                label: c.checkTls,
                ok: audit.secureContext,
                meta: audit.secureContext ? 'window.isSecureContext === true' : 'Non-HTTPS context',
              },
              {
                label: c.checkWebCrypto,
                ok: audit.webCryptoIntact,
                meta: audit.webCryptoIntact
                  ? `PASS · [native code] · ${audit.durationMs ?? '—'}ms`
                  : audit.webCryptoReason || 'Check failed',
              },
              {
                label: c.checkFrame,
                ok: audit.frameIsolated,
                meta: audit.frameIsolated ? 'window.top === window.self' : 'Embedded frame detected',
              },
              {
                label: c.checkCookies,
                ok: audit.jsTrackingCookiesCount === 0,
                meta:
                  audit.jsTrackingCookiesCount === 0
                    ? c.checkCookiesOk
                    : `${audit.jsTrackingCookiesCount} (${c.checkCookiesNote})`,
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="astryx-panel p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold text-[var(--color-text-primary)]">
                    {item.label}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--color-text-tertiary)] truncate">
                    {audit.running ? c.checking : item.meta}
                  </div>
                </div>
                {audit.running ? (
                  <Cpu className="w-4 h-4 text-[var(--color-text-tertiary)] animate-pulse shrink-0 mt-0.5" />
                ) : item.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[var(--color-warning-text)] shrink-0 mt-0.5" />
                )}
              </div>
            ))}
          </div>

          {/* Live Server HTTP Headers Table */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--color-border)]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-text-primary)]">
                {c.headersTitle}
              </span>
              {audit.checkedAt && (
                <span className="font-mono text-[11px] text-[var(--color-text-tertiary)]">
                  {audit.checkedAt}
                </span>
              )}
            </div>

            <div className="divide-y divide-[var(--color-border)] rounded-[var(--radius-element)] border border-[var(--color-border)] overflow-hidden">
              {audit.headers.map((h) => (
                <div
                  key={h.name}
                  className="px-3.5 py-2.5 bg-[var(--color-background-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="flex items-center gap-2 shrink-0">
                    {h.present ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-[var(--color-text-tertiary)] shrink-0" />
                    )}
                    <span className="font-mono text-[11px] font-semibold text-[var(--color-text-primary)]">
                      {h.name}
                    </span>
                  </div>
                  <span
                    className="font-mono text-[11px] text-[var(--color-text-secondary)] truncate sm:max-w-[58%] sm:text-right"
                    title={h.value || c.headerMissing}
                  >
                    {h.present ? h.value : c.headerMissing}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 03: DATA TRANSPARENCY MATRIX */}
      <section id="data" className="scroll-mt-20 space-y-5">
        <div className="space-y-1.5">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {c.s3Idx}
          </span>
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {c.s3Title}
          </h2>
        </div>

        <div className="astryx-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-background-subtle)] font-mono text-[11px] uppercase tracking-[0.04em] text-[var(--color-text-tertiary)]">
                  <th className="py-3 px-4 font-medium">{c.colData}</th>
                  <th className="py-3 px-4 font-medium">{c.colBrowser}</th>
                  <th className="py-3 px-4 font-medium">{c.colServer}</th>
                  <th className="py-3 px-4 font-medium">{c.colLifecycle}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {c.matrix.map((row, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="py-3.5 px-4 font-semibold text-[var(--color-text-primary)] whitespace-nowrap">
                      {row.type}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--color-text-secondary)] leading-relaxed">
                      {row.browser}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--color-text-secondary)] leading-relaxed">
                      {row.server}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--color-text-primary)] font-medium leading-relaxed">
                      {row.lifecycle}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* SECTION 04: HONEST THREAT MODEL */}
      <section id="threat-model" className="scroll-mt-20 space-y-5">
        <div className="space-y-1.5">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {c.s4Idx}
          </span>
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {c.s4Title}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--color-text-secondary)] leading-relaxed max-w-2xl">
            {c.s4Desc}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="astryx-surface p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--color-success)] shrink-0" />
              <span>{c.protectsTitle}</span>
            </div>
            <ul className="space-y-2.5 text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {c.protects.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <Check className="w-3.5 h-3.5 text-[var(--color-success)] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="astryx-surface p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-primary)]">
              <AlertTriangle className="w-4 h-4 text-[var(--color-warning-text)] shrink-0" />
              <span>{c.limitsTitle}</span>
            </div>
            <ul className="space-y-2.5 text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {c.limits.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <Lock className="w-3.5 h-3.5 text-[var(--color-text-tertiary)] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 05: WARRANT CANARY, DISCLOSURE & FAQ */}
      <section id="faq" className="scroll-mt-20 space-y-6">
        <div className="space-y-1.5">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-tertiary)]">
            {c.s5Idx}
          </span>
          <h2 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[var(--color-text-primary)]">
            {c.faqTitle}
          </h2>
        </div>

        {/* Warrant Canary & Disclosure Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="astryx-surface p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                {c.canaryTitle}
              </span>
            </div>
            <span className="inline-block font-mono text-[11px] text-[var(--color-success-text)]">
              {c.canaryDate}
            </span>
            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              {c.canaryBody}
            </p>
          </div>

          <div className="astryx-surface p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2">
              <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                {c.disclosureTitle}
              </span>
              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                {c.disclosureDesc}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="/.well-known/security.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="astryx-btn-secondary h-8 px-3 text-xs font-mono"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>security.txt</span>
              </a>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="astryx-btn-secondary h-8 px-3 text-xs font-mono"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{SUPPORT_EMAIL}</span>
              </a>
            </div>
          </div>
        </div>

        {/* FAQ Accordion */}
        <div className="astryx-surface divide-y divide-[var(--color-border)] overflow-hidden">
          {c.faqs.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[var(--color-overlay-hover)] transition-colors"
                >
                  <span className="text-xs sm:text-sm font-semibold text-[var(--color-text-primary)]">
                    {faq.q}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[var(--color-text-tertiary)] shrink-0 transition-transform duration-150 ${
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

        {/* Bottom CTA */}
        <div className="astryx-panel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-[var(--radius-element)] bg-[var(--color-accent)] text-[var(--color-on-accent)] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--color-text-primary)]">
                BurnNote Zero-Knowledge
              </div>
              <div className="text-xs text-[var(--color-text-secondary)]">
                AES-256-GCM v4 · PBKDF2-600k · RFC 3986 #fragment
              </div>
            </div>
          </div>
          <Link href="/" className="astryx-btn-primary h-9 px-5 text-xs shrink-0">
            <span>{c.ctaCreate}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>
    </div>
  );
}

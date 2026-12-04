import crypto from 'node:crypto';
import WebSocket from 'ws';
import { finalizeEvent, nip19 } from 'nostr-tools';
import { isSupabaseConfigured, supabaseAdmin } from '@/lib/supabase-admin';

export type PlatformType =
  | 'telegram'
  | 'x'
  | 'bluesky'
  | 'mastodon'
  | 'nostr'
  | 'telegraph'
  | 'threads'
  | 'devto'
  | 'hashnode'
  | 'linkedin'
  | 'discord'
  | 'sandbox';

export interface AutopostItem {
  id: string;
  title: string;
  text: string;
  titleUk?: string;
  textUk?: string;
  tags: string[];
  url: string;
  usedCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ChannelState {
  id: string;
  platform: PlatformType;
  label: string;
  target: string;
  enabled: boolean;
  cooldownHours: number;
  customCooldown?: boolean;
  lastPostedAt: string | null;
  lastPostId: string | null;
  consecutiveErrors: number;
  pausedReason: string | null;
}

export interface AutoposterState {
  enabled: boolean;
  dryRun: boolean;
  lastCycleAt: string | null;
  channels: Record<string, ChannelState>;
  posts: AutopostItem[];
}

export interface HistoryEntry {
  timestamp: string;
  channel_id: string;
  platform: string;
  target: string;
  post_id: string | null;
  status: 'sent' | 'dry_run' | 'error' | 'skipped';
  external_url: string | null;
  error: string | null;
  preview: string | null;
}

interface CloudConfig {
  siteUrl: string;
  maxConsecutiveErrors: number;
  defaultDryRun: boolean;
  defaultEnabled: boolean;
  telegram: {
    botToken: string;
    adminChatId: string;
    targetChannels: string[];
    cooldownHours: number;
  };
  x: {
    apiKey: string;
    apiSecret: string;
    accessToken: string;
    accessTokenSecret: string;
    cooldownHours: number;
  };
  bluesky: {
    handle: string;
    appPassword: string;
    cooldownHours: number;
  };
  mastodon: {
    instanceUrl: string;
    accessToken: string;
    cooldownHours: number;
  };
  nostr: {
    privateKeyHex: string;
    relays: string[];
    cooldownHours: number;
  };
  telegraph: {
    accessToken: string;
    cooldownHours: number;
  };
  threads: {
    userId: string;
    accessToken: string;
    cooldownHours: number;
  };
  devto: {
    apiKey: string;
    cooldownHours: number;
  };
  hashnode: {
    accessToken: string;
    publicationId: string;
    cooldownHours: number;
  };
  linkedin: {
    accessToken: string;
    authorUrn: string;
    cooldownHours: number;
  };
  discord: {
    webhookUrl: string;
    cooldownHours: number;
  };
  sandboxEnabled: boolean;
}

function toNum(v: string | undefined, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function toBool(v: string | undefined, fallback: boolean): boolean {
  if (!v) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

function toList(v: string | undefined): string[] {
  if (!v) return [];
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function getCloudAutoposterConfig(): CloudConfig {
  return {
    siteUrl: (
      process.env.PROMO_SITE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://burnnote-vault.vercel.app'
    ).replace(/\/$/, ''),
    maxConsecutiveErrors: Math.max(1, toNum(process.env.MAX_CONSECUTIVE_ERRORS, 3)),
    defaultDryRun: toBool(process.env.DRY_RUN, false),
    defaultEnabled: toBool(process.env.AUTO_START, true),
    telegram: {
      botToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
      adminChatId: (process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim(),
      targetChannels: toList(process.env.TELEGRAM_TARGET_CHANNELS),
      cooldownHours: toNum(process.env.TELEGRAM_COOLDOWN_HOURS, 12),
    },
    x: {
      apiKey: (process.env.X_API_KEY || '').trim(),
      apiSecret: (process.env.X_API_SECRET || '').trim(),
      accessToken: (process.env.X_ACCESS_TOKEN || '').trim(),
      accessTokenSecret: (process.env.X_ACCESS_TOKEN_SECRET || '').trim(),
      cooldownHours: toNum(process.env.X_COOLDOWN_HOURS, 4),
    },
    bluesky: {
      handle: (process.env.BLUESKY_HANDLE || '').trim(),
      appPassword: (process.env.BLUESKY_APP_PASSWORD || '').trim(),
      cooldownHours: toNum(process.env.BLUESKY_COOLDOWN_HOURS, 4),
    },
    mastodon: {
      instanceUrl: (process.env.MASTODON_INSTANCE_URL || 'https://mastodon.social').replace(
        /\/$/,
        ''
      ),
      accessToken: (process.env.MASTODON_ACCESS_TOKEN || '').trim(),
      cooldownHours: toNum(process.env.MASTODON_COOLDOWN_HOURS, 4),
    },
    nostr: {
      privateKeyHex: (process.env.NOSTR_PRIVATE_KEY_HEX || '').trim(),
      relays: toList(process.env.NOSTR_RELAYS).length
        ? toList(process.env.NOSTR_RELAYS)
        : [
            'wss://nos.lol',
            'wss://relay.primal.net',
            'wss://relay.snort.social',
            'wss://relay.damus.io',
            'wss://relay.nostr.band',
            'wss://nostr.mom',
          ],
      cooldownHours: toNum(process.env.NOSTR_COOLDOWN_HOURS, 4),
    },
    telegraph: {
      accessToken: (process.env.TELEGRAPH_ACCESS_TOKEN || '').trim(),
      cooldownHours: toNum(process.env.TELEGRAPH_COOLDOWN_HOURS, 24),
    },
    threads: {
      userId: (process.env.THREADS_USER_ID || '').trim(),
      accessToken: (process.env.THREADS_ACCESS_TOKEN || '').trim(),
      cooldownHours: toNum(process.env.THREADS_COOLDOWN_HOURS, 6),
    },
    devto: {
      apiKey: (process.env.DEVTO_API_KEY || '').trim(),
      cooldownHours: toNum(process.env.DEVTO_COOLDOWN_HOURS, 48),
    },
    hashnode: {
      accessToken: (process.env.HASHNODE_ACCESS_TOKEN || '').trim(),
      publicationId: (process.env.HASHNODE_PUBLICATION_ID || '').trim(),
      cooldownHours: toNum(process.env.HASHNODE_COOLDOWN_HOURS, 72),
    },
    linkedin: {
      accessToken: (process.env.LINKEDIN_ACCESS_TOKEN || '').trim(),
      authorUrn: (process.env.LINKEDIN_AUTHOR_URN || '').trim(),
      cooldownHours: toNum(process.env.LINKEDIN_COOLDOWN_HOURS, 24),
    },
    discord: {
      webhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),
      cooldownHours: toNum(process.env.DISCORD_COOLDOWN_HOURS, 12),
    },
    sandboxEnabled: toBool(process.env.SANDBOX_ENABLED, false),
  };
}

function createSeedPosts(siteUrl: string): AutopostItem[] {
  const now = new Date().toISOString();
  const base: Array<{
    id: string;
    path?: string;
    title: string;
    text: string;
    titleUk: string;
    textUk: string;
    tags: string[];
  }> = [
    {
      id: 'post_seed_env',
      title: 'Stop pasting .env secrets into Slack or Telegram',
      text: 'Still sending API keys, DB passwords, or .env snippets in chat history where they live forever? BurnNote encrypts your note in the browser with AES-256-GCM (the key stays in the URL #fragment, never sent to the server) and atomically destroys it after one read.',
      titleUk: 'Перестань кидати .env-секрети в робочі чати',
      textUk: 'API-ключі, паролі від БД та токени в історії Telegram чи Slack залишаються там назавжди. BurnNote шифрує нотатку прямо у браузері (AES-256-GCM, ключ у #fragment не потрапляє на сервер) і миттєво спалює її після першого прочитання.',
      tags: ['cybersecurity', 'privacy', 'devtools'],
    },
    {
      id: 'post_seed_botshield',
      title: 'Why link previews break self-destructing notes',
      text: 'Most one-time secret links get accidentally burned by Telegram, Slack, or Discord link-preview crawlers before the recipient even clicks. BurnNote uses a Preview & Bot Shield so only a real human click unlocks and wipes the note.',
      titleUk: 'Чому прев’ю месенджерів ламають одноразові нотатки',
      textUk: 'Звичайні сервіси «спалюють» секрет ще до того, як людина відкриє лінк — через ботів прев’ю в Telegram, Slack чи Discord. У BurnNote є Preview & Bot Shield: секрет розшифровується й видаляється лише після реального кліку.',
      tags: ['infosec', 'webdev', 'privacy'],
    },
    {
      id: 'post_seed_files',
      title: 'Share encrypted files up to 5 MB free (250 MB Pro/Enterprise) that self-destruct',
      text: 'Need to send a confidential PDF, .env, SSH key, or archive without leaving copies on cloud drives? BurnNote encrypts files up to 5 MB for free (no signup) and up to 250 MB on paid plans directly in your browser before upload, wiping them permanently after download.',
      titleUk: 'Передавай зашифровані файли до 5 МБ безкоштовно (до 250 МБ у тарифах) із самознищенням',
      textUk: 'Потрібно скинути конфіденційний PDF, .env, SSH-ключ чи архів без копій на Google Drive? BurnNote шифрує файли до 5 МБ безкоштовно (без реєстрації) прямо у браузері та назавжди знищує їх після завантаження.',
      tags: ['privacy', 'encryption', 'security'],
    },
    {
      id: 'post_seed_zeroknowledge',
      title: 'Zero-knowledge notes: even the server cannot read them',
      text: 'With BurnNote, your 256-bit key is generated locally via Web Crypto API and stays inside the URL hash (#key=...). Browsers never send URL fragments to servers—so nobody, not even the server operator, can decrypt your note.',
      titleUk: 'Zero-Knowledge: навіть сервер не може прочитати твою нотатку',
      textUk: '256-бітний ключ генерується у твоєму браузері через Web Crypto API і передається у хеші посилання (#key=...). Браузери ніколи не надсилають #fragment на сервер — ми фізично бачимо лише зашифрований набір байтів.',
      tags: ['zeroknowledge', 'cryptography', 'privacy'],
    },
    {
      id: 'post_seed_qr',
      title: 'Move credentials from laptop to phone without email',
      text: 'Need to copy a temporary password or token from your laptop to your phone without emailing yourself or leaving it in Saved Messages? Create a one-time BurnNote, scan the QR code, read it once, and it vanishes.',
      titleUk: 'Як безпечно перекинути пароль із ПК на телефон',
      textUk: 'Не надсилай паролі сам собі в пошту чи «Збережені». Створи одноразову нотатку в BurnNote, відскануй готовий QR-код телефоном — після прочитання запис безслідно зникне з бази.',
      tags: ['privacy', 'opsec', 'security'],
    },
    {
      id: 'post_seed_onboarding',
      title: 'Safer developer onboarding without password sprawl',
      text: 'Onboarding a new developer? Instead of dropping staging credentials into chat threads that stay searchable for years, wrap them in a one-time zero-knowledge BurnNote link that self-destructs on first view.',
      titleUk: 'Безпечний онбординг розробників без витоків у чатах',
      textUk: 'Передаєш доступи новому колезі? Замість паролів у робочому чаті, які потім висять у пошуку роками, надішли одноразове зашифроване посилання BurnNote — прочитав і знищилось.',
      tags: ['devops', 'infosec', 'teams'],
    },
    {
      id: 'post_seed_clients',
      title: 'Handing off hosting & CMS logins to clients cleanly',
      text: 'Freelancers and agencies: stop sending WordPress, cPanel, or Stripe credentials in plain email. Share a BurnNote link that expires after the client reads it once—zero plaintext passwords left in inboxes.',
      titleUk: 'Передача доступів клієнтам без паролів у пошті',
      textUk: 'Фрилансери й агенції: не лишайте доступи від хостингу, адмінок і серверів у відкритих листах. Надішліть клієнту одноразове посилання BurnNote — після перегляду дані автоматично зітруться.',
      tags: ['freelance', 'webdev', 'cybersecurity'],
    },
    {
      id: 'post_seed_atomic',
      title: 'Atomic DB deletion: no race conditions, no leftovers',
      text: 'A self-destructing note is only as good as its deletion logic. BurnNote uses transactional row-locking in PostgreSQL to return ciphertext and delete the record atomically—preventing double reads and lingering copies.',
      titleUk: 'Атомарне видалення: прочитати двічі неможливо',
      textUk: 'У BurnNote видалення відбувається атомарно всередині транзакції PostgreSQL із блокуванням рядка (FOR UPDATE): шифртекст віддається рівно один раз і тієї ж мілісекунди стирається з БД.',
      tags: ['postgres', 'backend', 'security'],
    },
    {
      id: 'post_seed_noaccount',
      title: 'No signup required: 10k chars, 5 MB files & password lock free',
      text: 'Good privacy tools should not demand an account just to send a secret. Open BurnNote without registering: send up to 10,000 chars, attach encrypted files up to 5 MB, add a PBKDF2-600k password lock, and pick timers from 5m to 24h—zero ad trackers.',
      titleUk: 'Без реєстрації: 10 000 символів, файли до 5 МБ і пароль-замок безкоштовно',
      textUk: 'Щоб безпечно передати пароль чи файл, не треба створювати акаунт. Відкрий BurnNote без реєстрації: до 10 000 символів, зашифровані файли до 5 МБ, пароль PBKDF2-600k і таймери від 5 хв до 24 год — з нулем рекламних трекерів.',
      tags: ['privacy', 'minimalism', 'security'],
    },
    {
      id: 'post_seed_email',
      title: 'Email was never designed for passwords or private keys',
      text: 'Every email sits unencrypted across multiple mail servers, backups, and synced devices forever. Next time you need to send sensitive info, send a BurnNote link instead—the secret vanishes the moment it is read.',
      titleUk: 'Email не створений для паролів і приватних ключів',
      textUk: 'Будь-який лист роками лежить у бекапах поштових серверів і на десятках пристроїв. Замість тексту пароля надішли посилання BurnNote — секрет зникне одразу після відкриття.',
      tags: ['infosec', 'privacy', 'email'],
    },
    {
      id: 'post_seed_ssh',
      title: 'Sharing temporary SSH or VPN configs safely',
      text: 'Need to pass a WireGuard config, .pem key, or temporary token to a teammate? Encrypt the file right inside your browser with BurnNote (up to 50MB) and let it burn immediately after download.',
      titleUk: 'Безпечна передача WireGuard-конфігів і SSH-ключів',
      textUk: 'Треба передати колезі конфіг VPN, .pem-ключ чи тимчасовий сертифікат? Завантаж його в BurnNote — браузер зашифрує файл локально, а після скачування він миттєво знищиться.',
      tags: ['sysadmin', 'devops', 'security'],
    },
    {
      id: 'post_seed_incident',
      title: 'Incident response tip: keep break-glass credentials ephemeral',
      text: 'During an outage or security incident, teams often paste emergency credentials into war-room chats and forget to rotate them. Sharing break-glass secrets via one-time BurnNote links keeps chat logs clean.',
      titleUk: 'Порада для ІБ: не засмічуй чати аварійними доступами',
      textUk: 'Під час інцидентів команди часто кидають термінові паролі в загальний чат і забувають про них. Передавай аварійні доступи через одноразові лінки BurnNote — історія чату залишиться чистою.',
      tags: ['cybersecurity', 'sre', 'infosec'],
    },
    {
      id: 'post_seed_webcrypto',
      title: 'Built on native Web Crypto API (AES-256-GCM)',
      text: 'No sketchy custom crypto. BurnNote relies on the browser-native Web Crypto API with AES-256-GCM authenticated encryption so both confidentiality and integrity are verified before your secret is displayed.',
      titleUk: 'Тільки перевірена криптографія Web Crypto API',
      textUk: 'Жодного «самописного» шифрування. BurnNote використовує нативний Web Crypto API браузера з автентифікованим шифруванням AES-256-GCM — підміна шифртексту технічно неможлива.',
      tags: ['cryptography', 'websecurity', 'privacy'],
    },
    {
      id: 'post_seed_slack',
      title: 'Chat history is an attacker’s favorite goldmine',
      text: 'When a single Slack or Discord account gets compromised, attackers immediately search chat history for "password", "API_KEY", and ".env". Keep secrets out of permanent chat logs with one-time BurnNote links.',
      titleUk: 'Історія чатів — перше, що шукають при зламі',
      textUk: 'При компрометації акаунта зловмисники одразу вводять у пошуку чату «пароль», «token» і «.env». Якщо передавати секрети через BurnNote, в історії лишається лише спалений порожній лінк.',
      tags: ['infosec', 'opsec', 'cybersecurity'],
    },
    {
      id: 'post_seed_docs',
      title: 'Send ID scans or sensitive PDFs without leaving cloud copies',
      text: 'Have to send a passport scan, signed contract, or tax PDF to an accountant or notary? Upload it to BurnNote—encrypted in-browser up to 50MB, downloaded once, and permanently erased.',
      titleUk: 'Надсилай документи та скани без слідів у хмарі',
      textUk: 'Потрібно скинути бухгалтеру, нотаріусу чи партнеру скан документа або договір? BurnNote зашифрує файл у браузері й назавжди видалить його одразу після одного завантаження.',
      tags: ['privacy', 'security', 'documents'],
    },
    {
      id: 'post_seed_wifi',
      title: 'Quickly share guest Wi-Fi or router passwords once',
      text: 'Sharing an office Wi-Fi password, server PIN, or temporary access code? Drop it in BurnNote, show the QR code or send the link, and rest easy knowing it expires after one view.',
      titleUk: 'Одноразова передача паролів Wi-Fi та кодів доступу',
      textUk: 'Потрібно дати тимчасовий доступ до офісної мережі, сервера чи кабінету? Створи нотатку в BurnNote або покажи QR-код — після відкриття дані автоматично зітруться.',
      tags: ['opsec', 'privacy', 'productivity'],
    },
    {
      id: 'post_seed_fragment',
      title: 'Why #fragment URLs matter for true zero-knowledge',
      text: 'Per RFC 3986, anything after `#` in a URL stays strictly inside your browser and is never included in HTTP requests or server access logs. That is how BurnNote delivers encryption keys without ever seeing them.',
      titleUk: 'Як працює #fragment у URL для справжньої приватності',
      textUk: 'За стандартом RFC 3986 усе, що після символу `#` в адресі, ніколи не передається в HTTP-запитах і не потрапляє в логи сервера. Саме там BurnNote тримає ключ розшифрування.',
      tags: ['webdev', 'cryptography', 'zeroknowledge'],
    },
    {
      id: 'post_seed_screenshots',
      title: 'Hold-to-peek & zero-footprint secret viewing',
      text: 'Reading a sensitive credential in a crowded office or coffee shop? BurnNote keeps secrets hidden behind deliberate reveal controls and destroys the server record the instant it is consumed.',
      titleUk: 'Безпечний перегляд секретів навіть у людному місці',
      textUk: 'Відкриваєш чутливі дані в офісі чи кав’ярні? BurnNote захищає вміст від випадкового засвічення на екрані та миттєво знищує запис на сервері після отримання.',
      tags: ['privacy', 'opsec', 'ux'],
    },
    {
      id: 'post_seed_backups',
      title: 'Passing encrypted database dumps or config archives',
      text: 'Stop dropping sensitive SQL dumps or config zip archives into public file-sharing sites that keep links alive for days. BurnNote encrypts up to 50MB client-side and deletes on first download.',
      titleUk: 'Передача дампів і конфігів без публічних файлообмінників',
      textUk: 'Не заливай чутливі бекапи чи архіви конфігурацій на файлообмінники, де вони висять тижнями. BurnNote шифрує файли до 50 МБ у браузері та стирає одразу після скачування.',
      tags: ['devops', 'security', 'privacy'],
    },
    {
      id: 'post_seed_hygiene',
      title: 'Digital hygiene habit that takes 5 seconds',
      text: 'Simple security habit for 2026: never type a password directly into a chat box. Wrap it in a one-time zero-knowledge BurnNote link first—takes 5 seconds and eliminates permanent credential leaks.',
      titleUk: 'Цифрова звичка на 5 секунд, що рятує від витоків',
      textUk: 'Просте правило кібергігієни: ніколи не вставляй пароль напряму в месенджер. Обгорни його в одноразовий BurnNote за 5 секунд — і в переписці не лишиться жодних секретів.',
      tags: ['cybersecurity', 'privacy', 'tips'],
    },
    {
      id: 'post_seed_api_keys',
      title: 'Rotating API keys? Deliver the new key cleanly',
      text: 'Rotating Stripe, OpenAI, or Supabase keys for your team? Deliver the new secret through a single-use BurnNote link so the fresh key never ends up sitting in plain text inside Slack or email.',
      titleUk: 'Оновлюєш API-ключі? Передай нові без сліду в чатах',
      textUk: 'Ротуєш ключі Stripe, OpenAI чи Supabase у команді? Передай новий ключ через одноразовий BurnNote, щоб свіжий секрет не осів відкритим текстом у Slack чи пошті.',
      tags: ['devtools', 'security', 'saas'],
    },
    {
      id: 'post_seed_remote',
      title: 'Remote teams: stop leaking credentials in DMs',
      text: 'Distributed teams share dozens of credentials every week across time zones. BurnNote lets you send encrypted one-time notes and 50MB files that wait safely until your teammate wakes up—then vanish forever.',
      titleUk: 'Для віддалених команд: секрети чекають, доки колега прокинеться',
      textUk: 'У розподілених командах доводиться скидати доступи в різні часові пояси. Зашифрована нотатка BurnNote безпечно дочекається колегу, захищена від ботів прев’ю, і зникне після перегляду.',
      tags: ['remotework', 'security', 'teams'],
    },
    {
      id: 'post_seed_audit',
      title: 'Why zero-footprint matters for compliance & privacy',
      text: 'The safest sensitive data is data you no longer store. BurnNote holds only opaque ciphertext temporarily and deletes it atomically upon retrieval—minimizing breach surface by design.',
      titleUk: 'Найбезпечніші дані — ті, яких більше немає на сервері',
      textUk: 'BurnNote тимчасово зберігає лише зашифрований текст без ключа і повністю видаляє запис у момент прочитання — навіть при гіпотетичному витоку БД там немає що красти.',
      tags: ['infosec', 'privacy', 'zeroknowledge'],
    },
    {
      id: 'post_seed_compare',
      title: 'BurnNote vs. "Delete message for everyone"',
      text: 'Deleting a password in chat after sending it still leaves notification previews, desktop caches, and server backups. Send a client-side encrypted BurnNote link instead so the plaintext never touches the chat app.',
      titleUk: 'BurnNote проти «Видалити повідомлення для всіх»',
      textUk: 'Навіть якщо ти видалиш пароль у чаті через хвилину, він міг лишитися в пуш-сповіщеннях, кеші та бекапах. З BurnNote відкритий текст пароля взагалі ніколи не потрапляє в месенджер.',
      tags: ['privacy', 'opsec', 'cybersecurity'],
    },
    {
      id: 'post_seed_try',
      title: 'Send a secret that leaves zero trace',
      text: 'Client-side AES-256-GCM encryption, Bot Shield against accidental link-preview burns, encrypted file transfers up to 250 MB, and QR sharing—all free to try with no account needed.',
      titleUk: 'Надсилай секрети, які не залишають жодного сліду',
      textUk: 'Клієнтське шифрування AES-256-GCM, захист від ботів прев’ю, передача зашифрованих файлів до 250 МБ і QR-коди — спробуй BurnNote прямо зараз без реєстрації.',
      tags: ['privacy', 'encryption', 'burnnote'],
    },
    {
      id: 'post_seed_offline_sandbox',
      path: '/trust#sandbox',
      title: "Don't trust 'Zero-Knowledge' claims — turn off Wi-Fi and verify it yourself",
      text: 'Any app can claim "military-grade encryption". On BurnNote /trust you can disconnect your Wi-Fi (or toggle Offline in DevTools), type a test secret, and watch real v4 AES-256-GCM + AAD encryption run 100% locally with 0 bytes sent.',
      titleUk: 'Не вір словам про Zero-Knowledge — вимкни Wi-Fi і перевір сам',
      textUk: 'Будь-який сайт може написати «надійне шифрування». На сторінці BurnNote /trust вимкни інтернет (або Offline у DevTools) і введи тестовий текст — шифрування v4 AES-256-GCM продовжить працювати локально (0 байт на сервер).',
      tags: ['infosec', 'webcrypto', 'privacy', 'devtools'],
    },
    {
      id: 'post_seed_vanilla_webcrypto',
      path: '/trust#sandbox',
      title: '12 lines of vanilla WebCrypto (zero BurnNote code) to verify our encryption',
      text: 'Skeptical of web encryption? Copy our 12-line standard browser crypto.subtle.decrypt snippet from /trust, paste it into DevTools Console, and independently decrypt our live v4 ciphertext without a single line of our code.',
      titleUk: '12 рядків чистого WebCrypto — розшифруй наш шифротекст без коду BurnNote',
      textUk: 'Сумніваєшся у веб-шифруванні? Скопіюй на /trust 12 рядків стандартного браузерного crypto.subtle.decrypt, встав у DevTools Console і незалежно розшифруй живий v4-пакет без жодного нашого скрипта.',
      tags: ['webcrypto', 'cryptography', 'javascript', 'infosec'],
    },
    {
      id: 'post_seed_compare_privnote',
      path: '/compare',
      title: 'BurnNote vs Privnote vs OneTimeSecret: open-source security breakdown',
      text: 'Compared BurnNote against Privnote and OneTimeSecret: open-source MIT codebase, client-side AES-256-GCM v4 + AAD, CSPRNG length padding, Split-Key 2FA, Shield Gate bot defense, and free 5 MB (up to 250 MB) encrypted files.',
      titleUk: 'BurnNote vs Privnote vs OneTimeSecret: відкритий код і технічне порівняння',
      textUk: 'Порівняли BurnNote з Privnote та OneTimeSecret: відкритий код (MIT), клієнтський AES-256-GCM v4 + AAD, приховування довжини секрету, Split-Key 2FA, захист від ботів прев’ю та безкоштовні файли до 5 МБ (до 250 МБ).',
      tags: ['privnote', 'privacy', 'infosec', 'devops'],
    },
    {
      id: 'post_seed_length_padding',
      path: '/trust#sandbox',
      title: 'Why a 4-digit PIN and a 24-word seed phrase look identical in our database',
      text: 'Standard AES-GCM still leaks plaintext length. BurnNote v4 packs every note into CSPRNG length-hiding buckets (512B+), so network sniffers and DB observers cannot tell if you sent a 4-digit PIN or a 24-word recovery phrase.',
      titleUk: 'Чому 4-значний PIN і 24-слівна seed-фраза виглядають однаково в нашій БД',
      textUk: 'Звичайний AES-GCM видає довжину повідомлення. У BurnNote v4 кожна нотатка вирівнюється CSPRNG-бакетами (512B+), тож ані трафік, ані база даних не видають навіть довжину твого секрету.',
      tags: ['cryptography', 'infosec', 'opsec', 'privacy'],
    },
    {
      id: 'post_seed_split_key_guide',
      path: '/guides#split-key',
      title: 'Even if Slack or Telegram gets hacked, Split-Key 2FA keeps your secret safe',
      text: 'With Two-Channel Split-Key 2FA, send the keyless BurnNote URL over Email/Slack and the separate 256-bit key over Signal/SMS. Compromising a single chat gives an attacker 0% of the decryption key.',
      titleUk: 'Навіть якщо Telegram чи Slack зламають — Split-Key 2FA не дасть відкрити секрет',
      textUk: 'У двоканальному режимі Split-Key 2FA ти шлеш посилання без ключа в один месенджер, а 256-бітний ключ — іншим каналом. Злом одного чату дає зловмиснику рівно 0% доступу.',
      tags: ['opsec', 'cybersecurity', 'privacy', 'devops'],
    },
    {
      id: 'post_seed_env_guide',
      path: '/guides#env-files',
      title: 'Stop pasting .env files and DB passwords into Slack or Gmail',
      text: 'Credentials pasted in chat stay indexed forever in backups and search. Here is our 15-second playbook for sharing .env variables and API tokens via one-time encrypted links that self-destruct after 1 read.',
      titleUk: 'Годі кидати .env файли й паролі від БД у Slack чи пошту',
      textUk: 'Ключі в месенджерах роками лежать у хмарних бекапах. Короткий гайд на 15 секунд: як передавати .env, токени й доступи через одноразові зашифровані лінки, що зникають після 1 читання.',
      tags: ['devops', 'webdev', 'infosec', 'programming'],
    },
    {
      id: 'post_seed_live_header_audit',
      path: '/trust#audit',
      title: 'Audit our live CSP, HSTS, COOP & WebCrypto integrity right in your browser',
      text: 'Zero marketing badges: open BurnNote /trust#audit to run a real-time WebCrypto anti-tamper self-test, verify 0 tracking cookies in document.cookie, and inspect live HTTP security headers straight from our server.',
      titleUk: 'Перевір живі HTTP-заголовки CSP, HSTS і WebCrypto прямо у своєму браузері',
      textUk: 'Жодних фейкових значків безпеки: відкрий /trust#audit, щоб у реальному часі перевірити нативний WebCrypto, переконатися у 0 трекінгових cookies і побачити живі заголовки безпеки сервера.',
      tags: ['appsec', 'cybersecurity', 'webdev', 'privacy'],
    },
    {
      id: 'post_seed_cookie_inventory',
      path: '/privacy',
      title: 'Zero ad pixels: every single cookie & localStorage key BurnNote uses, listed openly',
      text: 'We published a complete, plain-language inventory of every cookie and browser storage key BurnNote touches—zero ad networks, zero session replay, zero plaintext logs, and atomic SQL DELETE after read.',
      titleUk: 'Нуль рекламних пікселів: відкритий список кожного cookie і ключа браузера в BurnNote',
      textUk: 'Ми опублікували повний чесний реєстр кожного cookie та ключа localStorage у BurnNote: нуль рекламних трекерів, нуль логів вмісту нотаток і миттєвий SQL DELETE після читання.',
      tags: ['privacy', 'gdpr', 'infosec', 'webdev'],
    },
    {
      id: 'post_seed_password_generator',
      path: '/tools/password-generator',
      title: 'Free offline WebCrypto password generator with 1-click self-destructing sharing',
      text: 'Generate 8–64 char passwords locally using window.crypto.getRandomValues() (0 bytes sent to server), inspect entropy bits, and send the password in 1 click via a self-destructing BurnNote link.',
      titleUk: 'Локальний WebCrypto-генератор паролів із відправкою в 1 клік через BurnNote',
      textUk: 'Генеруй криптостійкі паролі до 64 символів локально в браузері (0 байт на сервер) і за 1 клік перетворюй на одноразову нотатку BurnNote, що згорає після прочитання.',
      tags: ['security', 'passwords', 'webcrypto', 'devtools'],
    },
    {
      id: 'post_seed_open_source_github',
      path: '/trust',
      title: 'BurnNote is now 100% open-source (MIT) — inspect every line of crypto yourself',
      text: 'Never trust closed-source secret tools blindly. BurnNote is MIT-licensed on GitHub (github.com/ura-png/burnnote): verify our client-side AES-256-GCM v4 WebCrypto, atomic PostgreSQL deletion, and 0 ad trackers directly in source.',
      titleUk: 'Код BurnNote тепер повністю відкритий (MIT) на GitHub — перевір шифрування сам',
      textUk: 'Не вір закритим сервісам на слово. Репозиторій BurnNote відкритий під ліцензією MIT (github.com/ura-png/burnnote): перевір клієнтський AES-256-GCM v4, атомарне видалення в БД і 0 рекламних трекерів напряму в коді.',
      tags: ['opensource', 'cryptography', 'privacy', 'infosec'],
    },
    {
      id: 'post_seed_free_5mb_password',
      path: '/',
      title: 'Upgraded Free tier: 5 MB encrypted files, password lock & 10k chars without signup',
      text: 'BurnNote Free now includes up to 10,000 chars, client-side encrypted files up to 5 MB, PBKDF2-600k password protection, and 5m–24h expiry timers—all with zero account required and zero ad pixels.',
      titleUk: 'Оновлений Free-тариф: файли до 5 МБ, захист паролем і 10k символів без реєстрації',
      textUk: 'У безкоштовному BurnNote без реєстрації тепер доступні: нотатки до 10 000 символів, шифровані файли до 5 МБ, додатковий пароль PBKDF2-600k та таймери від 5 хв до 24 год.',
      tags: ['privacy', 'security', 'devtools', 'encryption'],
    },
  ];

  return base.map((item) => {
    const { path: customPath, ...rest } = item as typeof item & { path?: string };
    return {
      ...rest,
      url: customPath ? `${siteUrl}${customPath}` : siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: now,
    };
  });
}

function buildConfiguredChannels(cfg: CloudConfig): ChannelState[] {
  const list: ChannelState[] = [];

  if (cfg.sandboxEnabled) {
    list.push({
      id: 'sandbox:local',
      platform: 'sandbox',
      label: 'Sandbox (Test)',
      target: 'local-test',
      enabled: true,
      cooldownHours: 1,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.telegram.botToken && cfg.telegram.targetChannels.length > 0) {
    for (const target of cfg.telegram.targetChannels) {
      const cleanId = target.replace(/[^a-zA-Z0-9_-]/g, '');
      list.push({
        id: `telegram:${cleanId}`,
        platform: 'telegram',
        label: `Telegram (${target})`,
        target,
        enabled: true,
        cooldownHours: cfg.telegram.cooldownHours,
        lastPostedAt: null,
        lastPostId: null,
        consecutiveErrors: 0,
        pausedReason: null,
      });
    }
  }

  if (cfg.x.apiKey && cfg.x.apiSecret && cfg.x.accessToken && cfg.x.accessTokenSecret) {
    list.push({
      id: 'x:main',
      platform: 'x',
      label: 'X (Twitter)',
      target: 'main',
      enabled: true,
      cooldownHours: cfg.x.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.bluesky.handle && cfg.bluesky.appPassword) {
    list.push({
      id: `bluesky:${cfg.bluesky.handle}`,
      platform: 'bluesky',
      label: `Bluesky (@${cfg.bluesky.handle})`,
      target: cfg.bluesky.handle,
      enabled: true,
      cooldownHours: cfg.bluesky.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.mastodon.instanceUrl && cfg.mastodon.accessToken) {
    let host = 'mastodon.social';
    try {
      host = new URL(cfg.mastodon.instanceUrl).host;
    } catch {}
    list.push({
      id: `mastodon:${host}`,
      platform: 'mastodon',
      label: `Mastodon (${host})`,
      target: host,
      enabled: true,
      cooldownHours: cfg.mastodon.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.nostr.privateKeyHex && /^[0-9a-f]{64}$/i.test(cfg.nostr.privateKeyHex)) {
    list.push({
      id: 'nostr:main',
      platform: 'nostr',
      label: 'Nostr (Privacy/Crypto)',
      target: 'relays',
      enabled: true,
      cooldownHours: cfg.nostr.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.telegraph.accessToken) {
    list.push({
      id: 'telegraph:main',
      platform: 'telegraph',
      label: 'Telegraph (SEO Articles)',
      target: 'telegra.ph',
      enabled: true,
      cooldownHours: cfg.telegraph.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.threads.userId && cfg.threads.accessToken) {
    list.push({
      id: 'threads:main',
      platform: 'threads',
      label: 'Threads (Meta)',
      target: cfg.threads.userId,
      enabled: true,
      cooldownHours: cfg.threads.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.devto.apiKey) {
    list.push({
      id: 'devto:main',
      platform: 'devto',
      label: 'Dev.to (Articles)',
      target: 'devto',
      enabled: true,
      cooldownHours: cfg.devto.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.hashnode.accessToken && cfg.hashnode.publicationId) {
    list.push({
      id: 'hashnode:main',
      platform: 'hashnode',
      label: 'Hashnode (Articles)',
      target: cfg.hashnode.publicationId,
      enabled: true,
      cooldownHours: cfg.hashnode.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.linkedin.accessToken && cfg.linkedin.authorUrn) {
    list.push({
      id: 'linkedin:main',
      platform: 'linkedin',
      label: 'LinkedIn',
      target: cfg.linkedin.authorUrn,
      enabled: true,
      cooldownHours: cfg.linkedin.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  if (cfg.discord.webhookUrl) {
    list.push({
      id: 'discord:webhook',
      platform: 'discord',
      label: 'Discord Webhook',
      target: 'webhook',
      enabled: true,
      cooldownHours: cfg.discord.cooldownHours,
      lastPostedAt: null,
      lastPostId: null,
      consecutiveErrors: 0,
      pausedReason: null,
    });
  }

  return list;
}

async function loadState(cfg: CloudConfig): Promise<AutoposterState> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase is not configured (SUPABASE_SERVICE_ROLE_KEY missing)');
  }

  const { data, error } = await supabaseAdmin
    .from('autoposter_state')
    .select('state')
    .eq('id', 'main')
    .maybeSingle();

  if (error) {
    throw new Error(`Supabase autoposter_state load failed: ${error.message}`);
  }

  let state: AutoposterState;
  if (data?.state) {
    const parsed = data.state as Partial<AutoposterState>;
    state = {
      enabled: parsed.enabled !== undefined ? Boolean(parsed.enabled) : cfg.defaultEnabled,
      dryRun: parsed.dryRun !== undefined ? Boolean(parsed.dryRun) : cfg.defaultDryRun,
      lastCycleAt: parsed.lastCycleAt || null,
      channels: parsed.channels && typeof parsed.channels === 'object' ? parsed.channels : {},
      posts: Array.isArray(parsed.posts) && parsed.posts.length > 0 ? parsed.posts : createSeedPosts(cfg.siteUrl),
    };
  } else {
    state = {
      enabled: cfg.defaultEnabled,
      dryRun: cfg.defaultDryRun,
      lastCycleAt: null,
      channels: {},
      posts: createSeedPosts(cfg.siteUrl),
    };
  }

  // Auto-merge & sync built-in seed posts (preserving custom user posts & usage stats)
  const seedPosts = createSeedPosts(cfg.siteUrl);
  const existingById = new Map(state.posts.map((p) => [p.id, p]));
  for (const seed of seedPosts) {
    const prev = existingById.get(seed.id);
    if (!prev) {
      state.posts.push(seed);
    } else if (seed.id.startsWith('post_seed_')) {
      prev.title = seed.title;
      prev.text = seed.text;
      prev.titleUk = seed.titleUk;
      prev.textUk = seed.textUk;
      prev.tags = seed.tags;
      prev.url = seed.url;
    } else {
      if (!prev.titleUk && seed.titleUk) prev.titleUk = seed.titleUk;
      if (!prev.textUk && seed.textUk) prev.textUk = seed.textUk;
    }
  }

  // Sync configured channels from env while preserving persisted timestamps & manual toggles
  const defs = buildConfiguredChannels(cfg);
  const seen = new Set<string>();
  for (const def of defs) {
    seen.add(def.id);
    const existing = state.channels[def.id];
    if (!existing) {
      state.channels[def.id] = def;
    } else {
      existing.platform = def.platform;
      existing.label = def.label;
      existing.target = def.target;
      if (!existing.customCooldown) {
        existing.cooldownHours = def.cooldownHours;
      }
    }
  }
  for (const [id, ch] of Object.entries(state.channels)) {
    if (!seen.has(id)) {
      ch.enabled = false;
      ch.pausedReason = ch.pausedReason || 'Removed from environment config';
    }
  }

  return state;
}

async function saveState(state: AutoposterState): Promise<void> {
  const { error } = await supabaseAdmin.from('autoposter_state').upsert({
    id: 'main',
    state,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    throw new Error(`Supabase autoposter_state save failed: ${error.message}`);
  }
}

async function appendHistory(entry: Omit<HistoryEntry, 'timestamp'>): Promise<void> {
  await supabaseAdmin.from('autoposter_history').insert({
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

async function readRecentHistory(limit = 10): Promise<HistoryEntry[]> {
  const { data } = await supabaseAdmin
    .from('autoposter_history')
    .select('timestamp,channel_id,platform,target,post_id,status,external_url,error,preview')
    .neq('status', 'visit')
    .order('timestamp', { ascending: false })
    .limit(limit);
  return (data || []) as HistoryEntry[];
}

async function getStats24h() {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data } = await supabaseAdmin
    .from('autoposter_history')
    .select('timestamp,channel_id,status,error')
    .neq('status', 'visit')
    .gte('timestamp', since)
    .order('timestamp', { ascending: false })
    .limit(200);

  const stats = {
    sent: 0,
    dry_run: 0,
    error: 0,
    skipped: 0,
    recentErrors: [] as Array<{ channel_id: string; error: string | null }>,
  };
  for (const row of data || []) {
    if (row.status === 'sent') stats.sent += 1;
    else if (row.status === 'dry_run') stats.dry_run += 1;
    else if (row.status === 'error') {
      stats.error += 1;
      if (stats.recentErrors.length < 3) {
        stats.recentErrors.push({ channel_id: row.channel_id, error: row.error });
      }
    } else if (row.status === 'skipped') stats.skipped += 1;
  }
  return stats;
}

// ------------------------------------------------------------------------------
// Formatting & Platform Adapters
// ------------------------------------------------------------------------------

const EN_CTAS = [
  'Try it free (no signup):',
  'Send a one-time secret:',
  'Zero-knowledge link:',
  'Encrypt & burn after reading:',
  'Try BurnNote:',
  '',
];

const UK_CTAS = [
  'Спробувати безкоштовно без реєстрації:',
  'Створити одноразову нотатку:',
  'Передати секрет безпечно:',
  'Зашифрувати зараз:',
];

async function maybeAiRewrite(
  post: AutopostItem,
  platform: PlatformType,
  isUk: boolean
): Promise<string | null> {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!groqKey && !geminiKey) return null;

  const lang = isUk ? 'Ukrainian' : 'English';
  const maxChars = platform === 'x' ? 215 : platform === 'bluesky' ? 230 : platform === 'mastodon' ? 380 : 650;
  const prompt = [
    `Rewrite this short promo post for BurnNote (zero-knowledge AES-256-GCM self-destructing notes & 50MB encrypted files) for ${platform} in ${lang}.`,
    `Keep it natural, helpful, developer/privacy-friendly, NOT spammy. Max ${maxChars} characters. Do NOT include the URL or hashtags (they will be appended). Output ONLY the rewritten text.`,
    '',
    `Original: ${isUk && post.textUk ? post.textUk : post.text}`,
  ].join('\n');

  try {
    if (groqKey) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.85,
          max_tokens: 240,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = String(data?.choices?.[0]?.message?.content || '').trim();
        if (text.length >= 40) return text;
      }
    }

    if (geminiKey) {
      const models = process.env.GEMINI_MODEL
        ? [process.env.GEMINI_MODEL.trim()]
        : ['gemini-flash-lite-latest', 'gemini-flash-latest', 'gemma-4-26b-a4b-it'];
      for (const model of models) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.85, maxOutputTokens: 350 },
            }),
            signal: AbortSignal.timeout(9000),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
          if (text.length >= 40) return text;
        }
      }
    }
  } catch {
    // Graceful fallback to deterministic variation engine
  }
  return null;
}

function withUtmSource(rawUrl: string, platform: PlatformType): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    u.searchParams.set('utm_source', platform);
    return u.toString();
  } catch {
    return rawUrl;
  }
}

async function preparePostForPlatform(
  post: AutopostItem,
  platform: PlatformType
): Promise<string> {
  const url = withUtmSource(post.url || '', platform);
  const isUk = platform === 'telegram' && Boolean(post.textUk);
  const rawBody = (await maybeAiRewrite(post, platform, isUk)) || (isUk ? post.textUk! : post.text);
  const title = isUk && post.titleUk ? post.titleUk : post.title;

  // Platform-specific discovery hashtags so low-follower accounts appear in curated feeds
  const platformBoostTags: Record<string, string[]> = {
    bluesky: ['infosec', 'cybersecurity', 'buildinpublic', 'privacy'],
    mastodon: ['infosec', 'cybersecurity', 'privacy', 'opensource', 'devtools'],
    nostr: ['privacy', 'infosec', 'foss', 'nostr', 'security'],
    x: ['cybersecurity', 'privacy', 'devtools'],
  };
  const merged = Array.from(
    new Set([
      ...(post.tags || ['privacy', 'security']),
      ...(platformBoostTags[platform] || ['privacy', 'security']),
      'burnnote',
    ])
  );
  const offset = (post.usedCount || 0) + Math.floor(Math.random() * merged.length);
  const rotatedTags = merged.map((_, i) => merged[(i + offset) % merged.length]);
  const tagCount = platform === 'x' ? 2 : platform === 'bluesky' ? 3 : 5;
  const tags = rotatedTags
    .slice(0, tagCount)
    .map((t) => `#${String(t).replace(/^#/, '')}`)
    .join(' ');

  if (platform === 'x' || platform === 'bluesky') {
    const limit = platform === 'x' ? 275 : 295;
    const cta = EN_CTAS[(post.usedCount || 0) % EN_CTAS.length];
    const ctaLine = cta ? `${cta} ${url}` : url;
    const suffix = `\n\n${ctaLine}${tags ? ` ${tags}` : ''}`;
    const maxBody = Math.max(60, limit - suffix.length);
    let body = rawBody.trim();
    if (body.length > maxBody) body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    return `${body}${suffix}`.trim();
  }

  if (platform === 'mastodon' || platform === 'nostr' || platform === 'threads' || platform === 'linkedin') {
    const limit = platform === 'linkedin' ? 1200 : 480;
    const cta = EN_CTAS[(post.usedCount || 0) % EN_CTAS.length];
    const ctaLine = cta ? `${cta} ${url}` : url;
    const suffix = `\n\n${ctaLine}${tags ? `\n${tags}` : ''}`;
    const maxBody = Math.max(80, limit - suffix.length);
    let body = rawBody.trim();
    if (body.length > maxBody) body = `${body.slice(0, maxBody - 1).trimEnd()}…`;
    return `${body}${suffix}`.trim();
  }

  if (platform === 'devto' || platform === 'hashnode') {
    const md = [
      rawBody.trim(),
      '',
      '## How Zero-Knowledge Ephemeral Sharing Works',
      '- **Client-Side AES-256-GCM:** The 256-bit key is generated inside your browser via Web Crypto API and placed in the URL `#fragment` (never transmitted to the server).',
      '- **Preview & Bot Shield:** Link-preview bots (Slack, Telegram, Discord) cannot accidentally consume the secret before your recipient clicks.',
      '- **Atomic Deletion:** Upon first read or file download (up to 50MB), the encrypted record is permanently erased from PostgreSQL.',
      '',
      `Try it free with no signup required: [${url}](${url})`,
    ].join('\n');
    return md;
  }

  if (platform === 'telegraph') {
    return rawBody.trim();
  }

  const header = title ? `🔥 ${title}\n\n` : '';
  const ukCta = UK_CTAS[(post.usedCount || 0) % UK_CTAS.length];
  const footer = url ? `\n\n🔐 ${ukCta}\n${url}` : '';
  return `${header}${rawBody.trim()}${footer}`.trim();
}

function percentEncode(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function buildXOAuth1Header(
  method: string,
  url: string,
  creds: CloudConfig['x']
): string {
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: creds.accessToken,
    oauth_version: '1.0',
  };

  const paramString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join('&');

  const baseString = [method.toUpperCase(), percentEncode(url), percentEncode(paramString)].join(
    '&'
  );
  const signingKey = `${percentEncode(creds.apiSecret)}&${percentEncode(creds.accessTokenSecret)}`;
  const signature = crypto.createHmac('sha1', signingKey).update(baseString).digest('base64');

  const headerParams: Record<string, string> = { ...oauthParams, oauth_signature: signature };
  const headerValue = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k])}"`)
    .join(', ');
  return `OAuth ${headerValue}`;
}

function extractBlueskyFacets(text: string) {
  const facets: Array<Record<string, unknown>> = [];
  const encoder = new TextEncoder();

  for (const match of text.matchAll(/https?:\/\/[^\s]+/g)) {
    const uri = match[0];
    const startChar = match.index ?? 0;
    const byteStart = encoder.encode(text.slice(0, startChar)).length;
    const byteEnd = byteStart + encoder.encode(uri).length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#link', uri }],
    });
  }

  for (const match of text.matchAll(/(^|\s)(#[a-zA-Z0-9_]+)/g)) {
    const full = match[0];
    const tagToken = match[2];
    const startChar = (match.index ?? 0) + (full.length - tagToken.length);
    const byteStart = encoder.encode(text.slice(0, startChar)).length;
    const byteEnd = byteStart + encoder.encode(tagToken).length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: 'app.bsky.richtext.facet#tag', tag: tagToken.slice(1) }],
    });
  }
  return facets;
}

class ApiError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function publishToPlatform(
  cfg: CloudConfig,
  channel: ChannelState,
  text: string,
  post?: AutopostItem
): Promise<{ externalUrl: string; preview: string }> {
  if (channel.platform === 'telegram') {
    const res = await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: channel.target, text, disable_web_page_preview: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new ApiError(
        `Telegram (${res.status}): ${data.description || res.statusText}`,
        data.error_code || res.status
      );
    }
    const msg = data.result;
    const username = msg?.chat?.username;
    return {
      externalUrl: username
        ? `https://t.me/${username}/${msg.message_id}`
        : `tg://chat/${channel.target}/${msg.message_id}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'x') {
    const endpoint = 'https://api.x.com/2/tweets';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: buildXOAuth1Header('POST', endpoint, cfg.x),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: text.slice(0, 280) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data.detail || data.title || JSON.stringify(data.errors || res.statusText);
      throw new ApiError(`X (${res.status}): ${detail}`, res.status);
    }
    const id = data?.data?.id || 'unknown';
    return { externalUrl: `https://x.com/i/web/status/${id}`, preview: text.slice(0, 140) };
  }

  if (channel.platform === 'bluesky') {
    const sessionRes = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: cfg.bluesky.handle, password: cfg.bluesky.appPassword }),
    });
    const session = await sessionRes.json().catch(() => ({}));
    if (!sessionRes.ok || !session.accessJwt) {
      throw new ApiError(
        `Bluesky auth (${sessionRes.status}): ${session.message || sessionRes.statusText}`,
        sessionRes.status
      );
    }
    const bodyText = text.slice(0, 300);
    const record: Record<string, unknown> = {
      $type: 'app.bsky.feed.post',
      text: bodyText,
      createdAt: new Date().toISOString(),
    };
    const facets = extractBlueskyFacets(bodyText);
    if (facets.length > 0) record.facets = facets;

    const postRes = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ repo: session.did, collection: 'app.bsky.feed.post', record }),
    });
    const postData = await postRes.json().catch(() => ({}));
    if (!postRes.ok) {
      throw new ApiError(
        `Bluesky post (${postRes.status}): ${postData.message || postRes.statusText}`,
        postRes.status
      );
    }
    const rkey = String(postData.uri || '').split('/').pop() || 'post';
    return {
      externalUrl: `https://bsky.app/profile/${cfg.bluesky.handle}/post/${rkey}`,
      preview: bodyText.slice(0, 140),
    };
  }

  if (channel.platform === 'mastodon') {
    const res = await fetch(`${cfg.mastodon.instanceUrl}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.mastodon.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status: text.slice(0, 500), visibility: 'public' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(`Mastodon (${res.status}): ${data.error || res.statusText}`, res.status);
    }
    return {
      externalUrl: data.url || `${cfg.mastodon.instanceUrl}/statuses/${data.id}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'nostr') {
    const skBytes = new Uint8Array(Buffer.from(cfg.nostr.privateKeyHex, 'hex'));
    const cleanTags = (post?.tags || ['privacy', 'infosec', 'burnnote'])
      .map((t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(Boolean)
      .slice(0, 4);
    const event = finalizeEvent(
      {
        kind: 1,
        created_at: Math.floor(Date.now() / 1000),
        tags: cleanTags.map((t) => ['t', t]),
        content: text.slice(0, 500),
      },
      skBytes
    );

    const results = await Promise.all(
      cfg.nostr.relays.map(
        (relayUrl) =>
          new Promise<{ relayUrl: string; ok: boolean; reason: string }>((resolve) => {
            const ws = new WebSocket(relayUrl, { handshakeTimeout: 5000 });
            const timer = setTimeout(() => {
              try {
                ws.close();
              } catch {}
              resolve({ relayUrl, ok: false, reason: 'timeout' });
            }, 6000);
            ws.on('open', () => ws.send(JSON.stringify(['EVENT', event])));
            ws.on('message', (raw) => {
              try {
                const msg = JSON.parse(raw.toString());
                if (msg[0] === 'OK' && msg[1] === event.id) {
                  clearTimeout(timer);
                  ws.close();
                  resolve({ relayUrl, ok: Boolean(msg[2]), reason: String(msg[3] || 'ok') });
                }
              } catch {}
            });
            ws.on('error', (err) => {
              clearTimeout(timer);
              resolve({ relayUrl, ok: false, reason: err.message });
            });
          })
      )
    );

    const accepted = results.filter((r) => r.ok);
    if (accepted.length === 0) {
      throw new ApiError(
        `Nostr relays rejected/failed: ${results.map((r) => `${r.relayUrl}:${r.reason}`).join('; ')}`,
        502
      );
    }
    const noteId = nip19.noteEncode(event.id);
    return {
      externalUrl: `https://primal.net/e/${noteId}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'telegraph') {
    const title = (post?.title || 'Zero-Knowledge Self-Destructing Notes with BurnNote').slice(0, 200);
    const siteUrl = withUtmSource(post?.url || cfg.siteUrl, 'telegraph');
    const contentNodes = [
      { tag: 'p', children: [text.trim()] },
      { tag: 'h3', children: ['Why BurnNote Zero-Knowledge Encryption?'] },
      {
        tag: 'ul',
        children: [
          {
            tag: 'li',
            children: [
              'Client-side AES-256-GCM encryption via Web Crypto API — the key lives only in the URL #fragment and never reaches the server.',
            ],
          },
          {
            tag: 'li',
            children: [
              'Preview & Bot Shield prevents Telegram, Slack, and Discord crawlers from accidentally burning your link.',
            ],
          },
          {
            tag: 'li',
            children: [
              'Supports encrypted text notes and confidential files up to 50MB with atomic deletion after one read.',
            ],
          },
        ],
      },
      {
        tag: 'p',
        children: [
          'Try BurnNote free with no registration required: ',
          { tag: 'a', attrs: { href: siteUrl }, children: [siteUrl] },
        ],
      },
    ];

    const res = await fetch('https://api.telegra.ph/createPage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_token: cfg.telegraph.accessToken,
        title,
        author_name: 'BurnNote — Zero-Knowledge Vault',
        author_url: siteUrl,
        content: contentNodes,
        return_content: false,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || !data?.result?.url) {
      throw new ApiError(
        `Telegraph (${res.status}): ${data.error || res.statusText}`,
        res.status
      );
    }
    return {
      externalUrl: data.result.url,
      preview: title,
    };
  }

  if (channel.platform === 'threads') {
    const createRes = await fetch(
      `https://graph.threads.net/v1.0/${encodeURIComponent(cfg.threads.userId)}/threads`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_type: 'TEXT',
          text: text.slice(0, 500),
          access_token: cfg.threads.accessToken,
        }),
      }
    );
    const createData = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !createData.id) {
      throw new ApiError(
        `Threads container (${createRes.status}): ${createData?.error?.message || createRes.statusText}`,
        createRes.status
      );
    }
    const pubRes = await fetch(
      `https://graph.threads.net/v1.0/${encodeURIComponent(cfg.threads.userId)}/threads_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          creation_id: createData.id,
          access_token: cfg.threads.accessToken,
        }),
      }
    );
    const pubData = await pubRes.json().catch(() => ({}));
    if (!pubRes.ok || !pubData.id) {
      throw new ApiError(
        `Threads publish (${pubRes.status}): ${pubData?.error?.message || pubRes.statusText}`,
        pubRes.status
      );
    }
    return {
      externalUrl: `https://www.threads.net/t/${pubData.id}`,
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'hashnode') {
    const articleTitle = (post?.title || 'Zero-Knowledge Self-Destructing Notes with BurnNote').slice(0, 120);
    const res = await fetch('https://gql.hashnode.com', {
      method: 'POST',
      headers: {
        Authorization: cfg.hashnode.accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: `mutation PublishPost($input: PublishPostInput!) { publishPost(input: $input) { post { id url title } } }`,
        variables: {
          input: {
            title: articleTitle,
            publicationId: cfg.hashnode.publicationId,
            contentMarkdown: text,
            tags: [{ slug: 'security', name: 'Security' }, { slug: 'privacy', name: 'Privacy' }],
          },
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.errors?.length || !data?.data?.publishPost?.post?.url) {
      throw new ApiError(
        `Hashnode (${res.status}): ${data.errors?.[0]?.message || res.statusText}`,
        res.status
      );
    }
    return {
      externalUrl: data.data.publishPost.post.url,
      preview: articleTitle,
    };
  }

  if (channel.platform === 'linkedin') {
    const res = await fetch('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.linkedin.accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: cfg.linkedin.authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: { text: text.slice(0, 1300) },
            shareMediaCategory: 'NONE',
          },
        },
        visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        `LinkedIn (${res.status}): ${data.message || res.statusText}`,
        res.status
      );
    }
    return {
      externalUrl: data.id ? `https://www.linkedin.com/feed/update/${data.id}` : 'https://www.linkedin.com',
      preview: text.slice(0, 140),
    };
  }

  if (channel.platform === 'devto') {
    const cleanTags = (post?.tags || ['security', 'privacy', 'webdev'])
      .map((t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(Boolean)
      .slice(0, 4);
    const articleTitle = (post?.title || 'Zero-Knowledge Self-Destructing Notes with BurnNote').slice(0, 120);
    const res = await fetch('https://dev.to/api/articles', {
      method: 'POST',
      headers: {
        'api-key': cfg.devto.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        article: {
          title: articleTitle,
          published: true,
          body_markdown: text,
          tags: cleanTags.length ? cleanTags : ['security', 'privacy'],
        },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ApiError(
        `Dev.to (${res.status}): ${data.error || res.statusText}`,
        res.status
      );
    }
    return {
      externalUrl: data.url || 'https://dev.to',
      preview: articleTitle,
    };
  }

  if (channel.platform === 'discord') {
    const url = cfg.discord.webhookUrl.includes('?')
      ? `${cfg.discord.webhookUrl}&wait=true`
      : `${cfg.discord.webhookUrl}?wait=true`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text.slice(0, 2000) }),
    });
    if (!res.ok) {
      throw new ApiError(`Discord (${res.status}): ${res.statusText}`, res.status);
    }
    return { externalUrl: 'discord://webhook', preview: text.slice(0, 140) };
  }

  // Sandbox
  return { externalUrl: `sandbox://${channel.target}/${Date.now()}`, preview: text.slice(0, 140) };
}

async function sendTelegramAdmin(cfg: CloudConfig, text: string): Promise<void> {
  if (!cfg.telegram.botToken || !cfg.telegram.adminChatId) return;
  await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cfg.telegram.adminChatId,
      text: text.slice(0, 4000),
      disable_web_page_preview: true,
    }),
  }).catch(() => {});
}

function isCooldownReady(ch: ChannelState, nowMs: number) {
  if (!ch.lastPostedAt) return { ready: true, remainingMs: 0 };
  const last = Date.parse(ch.lastPostedAt);
  if (Number.isNaN(last)) return { ready: true, remainingMs: 0 };
  const cdMs = (ch.cooldownHours || 1) * 3600_000;
  const elapsed = nowMs - last;
  return elapsed >= cdMs ? { ready: true, remainingMs: 0 } : { ready: false, remainingMs: cdMs - elapsed };
}

function fmtDuration(ms: number): string {
  if (ms <= 0) return 'готово';
  const mins = Math.ceil(ms / 60_000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}г ${m}хв` : `${m}хв`;
}

function pickNextPost(state: AutoposterState, channel: ChannelState): AutopostItem | null {
  if (!state.posts.length) return null;
  let candidates = state.posts.filter((p) => p.id !== channel.lastPostId);
  if (candidates.length === 0) candidates = state.posts;
  candidates.sort((a, b) => {
    if ((a.usedCount || 0) !== (b.usedCount || 0)) return (a.usedCount || 0) - (b.usedCount || 0);
    const aT = a.lastUsedAt ? Date.parse(a.lastUsedAt) : 0;
    const bT = b.lastUsedAt ? Date.parse(b.lastUsedAt) : 0;
    return aT - bT;
  });
  return candidates[0];
}

// ------------------------------------------------------------------------------
// Public Entrypoints: Cron Cycle & Telegram Webhook Handler
// ------------------------------------------------------------------------------

export async function runAutoposterCycle(options: {
  trigger: 'schedule' | 'manual';
  force?: boolean;
}) {
  const cfg = getCloudAutoposterConfig();
  const state = await loadState(cfg);

  if (options.trigger === 'schedule' && !state.enabled) {
    return { skipped: true, reason: 'paused', results: [] };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  state.lastCycleAt = nowIso;

  const activeChannels = Object.values(state.channels).filter((c) => c.enabled);
  const results: Array<{
    channelId: string;
    label: string;
    status: string;
    postId?: string;
    externalUrl?: string;
    error?: string;
    reason?: string;
    autoPaused?: boolean;
  }> = [];

  for (const ch of activeChannels) {
    const cd = isCooldownReady(ch, nowMs);
    if (!options.force && !cd.ready) {
      results.push({
        channelId: ch.id,
        label: ch.label,
        status: 'skipped',
        reason: `cooldown (${fmtDuration(cd.remainingMs)})`,
      });
      continue;
    }

    const post = pickNextPost(state, ch);
    if (!post) {
      results.push({ channelId: ch.id, label: ch.label, status: 'skipped', reason: 'черга порожня' });
      continue;
    }

    const formatted = await preparePostForPlatform(post, ch.platform);
    const isDryRun = state.dryRun || ch.platform === 'sandbox';

    try {
      const pub = isDryRun
        ? { externalUrl: `dry-run://${ch.platform}/${ch.target}`, preview: formatted.slice(0, 140) }
        : await publishToPlatform(cfg, ch, formatted, post);

      const status = isDryRun ? 'dry_run' : 'sent';
      ch.lastPostedAt = nowIso;
      ch.lastPostId = post.id;
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
      post.usedCount = (post.usedCount || 0) + 1;
      post.lastUsedAt = nowIso;

      await appendHistory({
        channel_id: ch.id,
        platform: ch.platform,
        target: ch.target,
        post_id: post.id,
        status,
        external_url: pub.externalUrl,
        error: null,
        preview: pub.preview,
      });

      results.push({
        channelId: ch.id,
        label: ch.label,
        postId: post.id,
        status,
        externalUrl: pub.externalUrl,
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number };
      const hardLimit =
        e.statusCode === 401 ||
        e.statusCode === 402 ||
        e.statusCode === 403 ||
        e.statusCode === 429;
      ch.consecutiveErrors = (ch.consecutiveErrors || 0) + 1;
      let autoPaused = false;
      if (hardLimit || ch.consecutiveErrors >= cfg.maxConsecutiveErrors) {
        ch.enabled = false;
        ch.pausedReason = `Auto-paused: ${e.message}`;
        autoPaused = true;
      }

      await appendHistory({
        channel_id: ch.id,
        platform: ch.platform,
        target: ch.target,
        post_id: post.id,
        status: 'error',
        external_url: null,
        error: e.message,
        preview: formatted.slice(0, 140),
      });

      results.push({
        channelId: ch.id,
        label: ch.label,
        postId: post.id,
        status: 'error',
        error: e.message,
        autoPaused,
      });
    }
  }

  await saveState(state);

  const meaningful = results.filter((r) => r.status !== 'skipped');
  if (meaningful.length > 0 || options.trigger === 'manual') {
    const modeTag = state.dryRun ? '[DRY-RUN]' : '[LIVE 24/7]';
    const lines = [
      `📊 Звіт автопостингу ${modeTag} (${options.trigger === 'manual' ? 'ручний' : 'за розкладом'})`,
      '',
    ];
    for (const r of results) {
      if (r.status === 'sent') lines.push(`✅ ${r.label} — опубліковано\n   ${r.externalUrl || ''}`);
      else if (r.status === 'dry_run') lines.push(`🧪 ${r.label} — тест (${r.postId})`);
      else if (r.status === 'error') {
        lines.push(`❌ ${r.label} — помилка${r.autoPaused ? ' [АВТО-ПАУЗА]' : ''}: ${r.error}`);
      } else lines.push(`⏭ ${r.label} — пропущено (${r.reason})`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
  }

  return { skipped: false, results };
}

export async function handleTelegramWebhookUpdate(update: Record<string, unknown>) {
  const cfg = getCloudAutoposterConfig();
  const msg = update.message as
    | { chat?: { id?: number | string }; text?: string }
    | undefined;
  if (!msg?.chat?.id) return { handled: false };

  // Strict Admin-Only Guard
  if (!cfg.telegram.adminChatId || String(msg.chat.id) !== cfg.telegram.adminChatId) {
    return { authorized: false };
  }

  const rawText = String(msg.text || '').trim();
  if (!rawText) return { authorized: true, handled: false };

  const state = await loadState(cfg);
  const [cmdToken, ...rest] = rawText.split(/\s+/);
  const cmd = cmdToken.split('@')[0].toLowerCase();
  const argsText = rawText.slice(cmdToken.length).trim();

  if (cmd === '/start' || cmd === '/help') {
    await sendTelegramAdmin(
      cfg,
      [
        '☁️ BurnNote Autoposter (24/7 Vercel + Supabase)',
        '',
        '/status — стан, лічильники за 24г, помилки',
        '/stats — статистика візитів сайту, джерел трафіку та переглядів',
        '/pause — поставити на паузу',
        '/resume — відновити автопостинг',
        '/run_now — запустити цикл зараз (або /run_now force)',
        '/queue — черга постів і майданчиків',
        '/channels — список каналів та cooldown',
        '/toggle <channel_id> — увімкнути/вимкнути канал',
        '/cooldown <channel_id> <годин> — змінити кулдаун конкретного майданчика',
        '/add_post <текст> — додати пост у чергу',
        '/history — останні 10 записів журналу',
        '/dryrun on|off — тестовий / бойовий режим',
        '',
        '💡 Будь-яке звичайне повідомлення автоматично додається як нова ідея в чергу.',
      ].join('\n')
    );
    return { authorized: true, command: cmd };
  }

  if (cmd === '/stats') {
    const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();
    const since7d = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();

    const [{ data: visits7d }, { data: secLogs }] = await Promise.all([
      supabaseAdmin
        .from('autoposter_history')
        .select('timestamp,channel_id,post_id,target')
        .eq('status', 'visit')
        .gte('timestamp', since7d)
        .limit(2000),
      supabaseAdmin
        .from('security_logs')
        .select('action')
        .gte('created_at', since24h)
        .in('action', ['NOTE_CREATED', 'NOTE_CONSUMED', 'USER_SIGNUP'])
        .limit(500),
    ]);

    const rows7d = (visits7d || []) as Array<{
      timestamp: string;
      channel_id: string;
      post_id: string;
      target: string;
    }>;
    const rows24h = rows7d.filter((r) => r.timestamp >= since24h);
    const uniq24h = new Set(rows24h.map((r) => r.post_id)).size;
    const uniq7d = new Set(rows7d.map((r) => r.post_id)).size;

    const bySource: Record<string, number> = {};
    for (const r of rows7d) {
      const s = r.channel_id || 'direct';
      bySource[s] = (bySource[s] || 0) + 1;
    }
    const topSources = Object.entries(bySource)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const logRows = (secLogs || []) as Array<{ action: string }>;
    const notesCreated = logRows.filter((l) => l.action === 'NOTE_CREATED').length;
    const notesBurned = logRows.filter((l) => l.action === 'NOTE_CONSUMED').length;

    // Live platform views (best-effort)
    let devtoViews = 0;
    let devtoCount = 0;
    if (cfg.devto.apiKey) {
      try {
        const arts = (await fetch('https://dev.to/api/articles/me/published', {
          headers: { 'api-key': cfg.devto.apiKey },
          signal: AbortSignal.timeout(4000),
        }).then((r) => r.json())) as Array<{ page_views_count?: number }>;
        if (Array.isArray(arts)) {
          devtoCount = arts.length;
          devtoViews = arts.reduce((acc, a) => acc + (a.page_views_count || 0), 0);
        }
      } catch {}
    }

    let tgViews = 0;
    if (cfg.telegraph.accessToken) {
      try {
        const tp = (await fetch(
          `https://api.telegra.ph/getPageList?access_token=${encodeURIComponent(cfg.telegraph.accessToken)}&limit=20`,
          { signal: AbortSignal.timeout(4000) }
        ).then((r) => r.json())) as { result?: { pages?: Array<{ views?: number }> } };
        tgViews = (tp.result?.pages || []).reduce((acc, p) => acc + (p.views || 0), 0);
      } catch {}
    }

    let bskyFollowers = 0;
    if (cfg.bluesky.handle) {
      try {
        const bp = (await fetch(
          `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(cfg.bluesky.handle)}`,
          { signal: AbortSignal.timeout(4000) }
        ).then((r) => r.json())) as { followersCount?: number };
        bskyFollowers = bp.followersCount || 0;
      } catch {}
    }

    const lines = [
      '📈 Статистика BurnNote',
      '',
      '👥 Відвідувачі сайту (Zero-Cookie):',
      `• За 24 год: ${uniq24h} унік. (${rows24h.length} переглядів)`,
      `• За 7 днів: ${uniq7d} унік. (${rows7d.length} переглядів)`,
      '',
      '🔥 Дії за 24 год:',
      `• Створено нотаток: ${notesCreated} | Прочитано/спалено: ${notesBurned}`,
      '',
      '📣 Охоплення на майданчиках:',
      `• Dev.to: ${devtoViews} переглядів (${devtoCount} статей)`,
      `• Telegraph: ${tgViews} переглядів`,
      `• Bluesky: ${bskyFollowers} підписників`,
    ];

    if (topSources.length > 0) {
      lines.push('', '🌐 Джерела переходів (7 днів):');
      for (const [src, cnt] of topSources) {
        lines.push(`• ${src}: ${cnt}`);
      }
    }

    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/status') {
    const stats = await getStats24h();
    const channels = Object.values(state.channels);
    const activeCount = channels.filter((c) => c.enabled).length;
    const aiProvider = (process.env.GROQ_API_KEY || '').trim()
      ? '🟢 Groq AI (авто-рерайт)'
      : (process.env.GEMINI_API_KEY || '').trim()
        ? '🟢 Gemini AI (авто-рерайт)'
        : '⚪ Вбудований варіатор';
    const lines = [
      '☁️ Стан BurnNote Autoposter (24/7 Cloud)',
      `• Автопостинг: ${state.enabled ? '🟢 АКТИВНИЙ' : '⏸ НА ПАУЗІ'}`,
      `• Режим: ${state.dryRun ? '🧪 DRY-RUN' : '🚀 LIVE'}`,
      `• AI-рерайт: ${aiProvider}`,
      `• Активних каналів: ${activeCount} / ${channels.length}`,
      `• Постів у черзі: ${state.posts.length}`,
      `• Останній цикл: ${state.lastCycleAt ? new Date(state.lastCycleAt).toLocaleString('uk-UA') : 'ще не було'}`,
      '',
      '📊 За останні 24 години:',
      `• Опубліковано (LIVE): ${stats.sent}`,
      `• Тестових (DRY-RUN): ${stats.dry_run}`,
      `• Помилок: ${stats.error}`,
    ];
    if (stats.recentErrors.length > 0) {
      lines.push('', '⚠️ Останні помилки:');
      for (const e of stats.recentErrors) lines.push(`• [${e.channel_id}] ${e.error}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/pause') {
    state.enabled = false;
    await saveState(state);
    await sendTelegramAdmin(cfg, '⏸ Автопостинг поставлено на паузу. Відновити: /resume');
    return { authorized: true, command: cmd };
  }

  if (cmd === '/resume') {
    state.enabled = true;
    await saveState(state);
    await sendTelegramAdmin(
      cfg,
      `▶️ Автопостинг відновлено! Режим: ${state.dryRun ? 'DRY-RUN' : 'LIVE 24/7'}.`
    );
    return { authorized: true, command: cmd };
  }

  if (cmd === '/run_now') {
    const force = rest[0]?.toLowerCase() === 'force';
    await sendTelegramAdmin(
      cfg,
      force ? '🚀 Запускаю примусовий цикл...' : '🚀 Запускаю цикл публікації зараз...'
    );
    await runAutoposterCycle({ trigger: 'manual', force });
    return { authorized: true, command: cmd };
  }

  if (cmd === '/channels' || cmd === '/queue') {
    const nowMs = Date.now();
    const lines: string[] = [];
    if (cmd === '/queue') {
      lines.push(`🗂 Черга постів (${state.posts.length}):`);
      state.posts.slice(0, 8).forEach((p, idx) => {
        lines.push(`${idx + 1}. [${p.id}] (разів: ${p.usedCount || 0}) — ${p.title}`);
      });
      lines.push('');
    }
    lines.push(`📢 Майданчики (${Object.keys(state.channels).length}):`);
    for (const ch of Object.values(state.channels)) {
      const cd = isCooldownReady(ch, nowMs);
      const icon = ch.enabled ? '🟢' : '⏸';
      const cdText = cd.ready ? 'готовий' : `чекати ${fmtDuration(cd.remainingMs)}`;
      const pauseNote = ch.pausedReason ? ` — ${ch.pausedReason}` : '';
      lines.push(`${icon} ${ch.label} (${ch.id}) | ${ch.cooldownHours}г | ${cdText}${pauseNote}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/cooldown') {
    const id = rest[0];
    const hours = Number(rest[1]);
    const ch = id ? state.channels[id] : null;
    if (!ch || !Number.isFinite(hours) || hours < 0.5 || hours > 720) {
      await sendTelegramAdmin(
        cfg,
        'Використання: /cooldown <channel_id> <годин>\nНаприклад: /cooldown bluesky:burnnote00.bsky.social 6\nСписок ID: /channels'
      );
      return { authorized: true, command: cmd };
    }
    ch.cooldownHours = hours;
    ch.customCooldown = true;
    await saveState(state);
    await sendTelegramAdmin(
      cfg,
      `⏱ Кулдаун для ${ch.label} змінено на ${hours} год (збережено в Supabase).`
    );
    return { authorized: true, command: cmd };
  }

  if (cmd === '/toggle') {
    const id = rest[0];
    const ch = id ? state.channels[id] : null;
    if (!ch) {
      await sendTelegramAdmin(cfg, 'Використання: /toggle <channel_id>\nСписок: /channels');
      return { authorized: true, command: cmd };
    }
    ch.enabled = !ch.enabled;
    if (ch.enabled) {
      ch.consecutiveErrors = 0;
      ch.pausedReason = null;
    }
    await saveState(state);
    await sendTelegramAdmin(cfg, `${ch.enabled ? '✅ Увімкнено' : '⏸ Вимкнено'}: ${ch.label}`);
    return { authorized: true, command: cmd };
  }

  if (cmd === '/dryrun') {
    const mode = (rest[0] || '').toLowerCase();
    if (mode === 'on' || mode === 'true') {
      state.dryRun = true;
      await saveState(state);
      await sendTelegramAdmin(cfg, '🧪 DRY-RUN увімкнено.');
    } else if (mode === 'off' || mode === 'false') {
      state.dryRun = false;
      await saveState(state);
      await sendTelegramAdmin(cfg, '🟢 DRY-RUN вимкнено — бойовий режим LIVE 24/7!');
    } else {
      await sendTelegramAdmin(
        cfg,
        `Поточний режим: ${state.dryRun ? 'DRY-RUN' : 'LIVE'}\nЗмінити: /dryrun on або /dryrun off`
      );
    }
    return { authorized: true, command: cmd };
  }

  if (cmd === '/history') {
    const items = await readRecentHistory(10);
    if (!items.length) {
      await sendTelegramAdmin(cfg, '📜 Журнал публікацій поки порожній.');
      return { authorized: true, command: cmd };
    }
    const lines = ['📜 Останні 10 записів:'];
    for (const item of items) {
      const icon =
        item.status === 'sent' ? '✅' : item.status === 'dry_run' ? '🧪' : item.status === 'error' ? '❌' : '⏭';
      const detail = item.error ? `Помилка: ${item.error}` : item.external_url || item.post_id || '';
      lines.push(`${icon} [${item.channel_id}] ${item.status} — ${detail}`);
    }
    await sendTelegramAdmin(cfg, lines.join('\n'));
    return { authorized: true, command: cmd };
  }

  if (cmd === '/add_post' || !rawText.startsWith('/')) {
    const text = cmd === '/add_post' ? argsText : rawText;
    if (!text) {
      await sendTelegramAdmin(cfg, 'Надішли текст: /add_post Ваш промо-текст');
      return { authorized: true, command: cmd };
    }
    const post: AutopostItem = {
      id: `post_${crypto.randomBytes(4).toString('hex')}`,
      title: text.slice(0, 80),
      text,
      tags: ['privacy', 'security', 'burnnote'],
      url: cfg.siteUrl,
      usedCount: 0,
      lastUsedAt: null,
      createdAt: new Date().toISOString(),
    };
    state.posts.unshift(post);
    await saveState(state);
    await sendTelegramAdmin(
      cfg,
      `💡 Додано в чергу (${post.id})!\n"${post.text.slice(0, 180)}"\nУсього в черзі: ${state.posts.length}`
    );
    return { authorized: true, command: 'add_post', postId: post.id };
  }

  await sendTelegramAdmin(cfg, `Невідома команда: ${cmd}\nСписок команд: /help`);
  return { authorized: true, command: 'unknown' };
}

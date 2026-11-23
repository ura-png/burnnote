import crypto from 'crypto';
import dns from 'dns';
import { checkDistributedRateLimit } from '@/lib/rate-limit-server';

// ==============================================================================
// 1. Disposable / Temporary Email Domain Blocklist
// ==============================================================================

const DISPOSABLE_EMAIL_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '10minmail.com',
  '20minutemail.com',
  '20minutemail.it',
  '33mail.com',
  'anonbox.net',
  'anonymbox.com',
  'binkmail.com',
  'bobmail.info',
  'burnermail.io',
  'crazymailing.com',
  'deadaddress.com',
  'discard.email',
  'discardmail.com',
  'discardmail.de',
  'disposable.email',
  'disposableaddress.com',
  'disposableemailaddresses.com',
  'disposableinbox.com',
  'dispostable.com',
  'dodgeit.com',
  'dropmail.me',
  'emaildrop.io',
  'emailfake.com',
  'emailondeck.com',
  'emailtemporanea.com',
  'emailtemporario.com.br',
  'emkei.cz',
  'fakemail.net',
  'fakemailgenerator.com',
  'fakeinbox.com',
  'filzmail.com',
  'fmail.cc',
  'generator.email',
  'getairmail.com',
  'getnada.com',
  'getonemail.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'hottemp.com',
  'incognitomail.com',
  'incognitomail.net',
  'incognitomail.org',
  'inboxalias.com',
  'inboxbear.com',
  'inboxkitten.com',
  'instant-mail.de',
  'jetable.org',
  'koszmail.pl',
  'kurzepost.de',
  'letthemeatspam.com',
  'linshi-email.com',
  'mail-temp.com',
  'mail-temporaire.fr',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailforspam.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator.org',
  'mailinator2.com',
  'mailnesia.com',
  'mailnull.com',
  'mailsac.com',
  'mailscrap.com',
  'mailtemp.info',
  'mailtothis.com',
  'meltmail.com',
  'mintemail.com',
  'moakt.cc',
  'moakt.co',
  'moakt.com',
  'moakt.ws',
  'mohmal.com',
  'mohmal.im',
  'mohmal.in',
  'mohmal.tech',
  'mt2014.com',
  'mt2015.com',
  'my10minutemail.com',
  'mytemp.email',
  'mytrashmail.com',
  'nada.email',
  'nada.ltd',
  'neverbox.com',
  'no-spam.ws',
  'nowmymail.com',
  'objectmail.com',
  'one-time.email',
  'oneoffmail.com',
  'owlpic.com',
  'pokemail.net',
  'proxymail.eu',
  'putthisinyourspamdatabase.com',
  'quickinbox.com',
  'rcpt.at',
  'reallymymail.com',
  'recode.me',
  'recursor.net',
  'rhyta.com',
  'rtrtr.com',
  's0ny.net',
  'safe-mail.net',
  'sharklasers.com',
  'shieldemail.com',
  'shiftmail.com',
  'shortmail.net',
  'sinnlos-mail.de',
  'slapsfromlastnight.com',
  'slaskpost.se',
  'smashmail.de',
  'sneakemail.com',
  'snkmail.com',
  'sofort-mail.de',
  'spam4.me',
  'spamavert.com',
  'spambog.com',
  'spambog.de',
  'spambog.ru',
  'spambox.us',
  'spamcero.com',
  'spamcorptastic.com',
  'spamcowboy.com',
  'spamex.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhole.com',
  'spaml.com',
  'spammotel.com',
  'spamobox.com',
  'spamspot.com',
  'spamthis.co.uk',
  'spamtrail.com',
  'superrito.com',
  'tagyourself.com',
  'teleworm.us',
  'temp-mail.de',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempalias.com',
  'tempe-mail.com',
  'tempemail.biz',
  'tempemail.co.za',
  'tempemail.com',
  'tempemail.net',
  'tempinbox.co.uk',
  'tempinbox.com',
  'tempmail.co',
  'tempmail.de',
  'tempmail.eu',
  'tempmail.it',
  'tempmail.net',
  'tempmail.plus',
  'tempmail.us',
  'tempmail2.com',
  'tempmailaddress.com',
  'tempmailer.com',
  'tempmailo.com',
  'tempr.email',
  'tempsky.com',
  'thanksnospam.info',
  'throwam.com',
  'throwaway.email',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tmail.ws',
  'tmailinator.com',
  'tmpmail.net',
  'tmpmail.org',
  'trash-amil.com',
  'trash-mail.at',
  'trash-mail.com',
  'trash-mail.de',
  'trash2009.com',
  'trashdevil.com',
  'trashemail.de',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'trashmailer.com',
  'trashymail.com',
  'tyldd.com',
  'uggsrock.com',
  'wegwerfadresse.de',
  'wegwerfemail.com',
  'wegwerfemail.de',
  'wegwerfmail.de',
  'wegwerfmail.net',
  'wegwerfmail.org',
  'wetrainbayarea.com',
  'wh4f.org',
  'whatiaas.com',
  'whopy.com',
  'wuzupmail.net',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'zetmail.com',
  'zippymail.info',
]);

export function extractEmailDomain(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return null;
  const domain = trimmed.slice(atIndex + 1).replace(/\.+$/, '');
  if (!domain || !domain.includes('.') || domain.length > 253) return null;
  return domain;
}

export function isDisposableEmailDomain(domain: string): boolean {
  const normalized = domain.trim().toLowerCase().replace(/\.+$/, '');
  if (DISPOSABLE_EMAIL_DOMAINS.has(normalized)) return true;

  // Match subdomains of blocked disposable domains (e.g., foo.mailinator.com)
  const parts = normalized.split('.');
  for (let i = 1; i < parts.length - 1; i++) {
    const parent = parts.slice(i).join('.');
    if (DISPOSABLE_EMAIL_DOMAINS.has(parent)) return true;
  }
  return false;
}

/**
 * Verifies that an email domain has at least one valid DNS MX record using `dns.promises.resolveMx`.
 * Rejects non-existent domains (`ENOTFOUND`, `ENODATA`, null MX `exchange === ''`).
 */
export async function verifyEmailDomainMx(domain: string): Promise<{
  valid: boolean;
  reason?: 'no_mx' | 'invalid_domain';
}> {
  const normalized = domain.trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(normalized)) {
    return { valid: false, reason: 'invalid_domain' };
  }

  try {
    const records = await Promise.race([
      dns.promises.resolveMx(normalized),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('DNS timeout'), { code: 'ETIMEOUT' })), 3500)
      ),
    ]);

    if (!Array.isArray(records) || records.length === 0) {
      return { valid: false, reason: 'no_mx' };
    }

    // RFC 7505 Null MX check (exchange === '' or '.') means domain explicitly refuses email
    const hasUsableMx = records.some(
      (rec) => typeof rec.exchange === 'string' && rec.exchange.trim() !== '' && rec.exchange.trim() !== '.'
    );
    if (!hasUsableMx) {
      return { valid: false, reason: 'no_mx' };
    }

    return { valid: true };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ENOTIMP' || code === 'ESERVFAIL') {
      return { valid: false, reason: 'no_mx' };
    }
    // Transient network timeout in restricted environments: fail closed if obviously invalid, else allow retry
    if (code === 'ETIMEOUT' || code === 'EAI_AGAIN') {
      return { valid: true };
    }
    return { valid: false, reason: 'no_mx' };
  }
}

export async function validateRealEmailForSignup(email: string): Promise<{
  valid: boolean;
  error?: string;
}> {
  // Reject non-ASCII homoglyphs, control chars, and invisible zero-width spoofing chars in email addresses
  if (/[^\x20-\x7E]/.test(email) || /[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/.test(email)) {
    return { valid: false, error: 'Електронна адреса містить недопустимі символи. Використовуйте латинські символи.' };
  }
  const domain = extractEmailDomain(email);
  if (!domain) {
    return { valid: false, error: 'Введіть коректну електронну адресу.' };
  }

  if (isDisposableEmailDomain(domain)) {
    return {
      valid: false,
      error: 'Тимчасові та одноразові поштові адреси не підтримуються. Використайте постійну пошту.',
    };
  }

  const mxCheck = await verifyEmailDomainMx(domain);
  if (!mxCheck.valid) {
    return {
      valid: false,
      error: 'Домен цієї пошти не приймає листи (відсутні DNS MX-записи). Перевірте адресу.',
    };
  }

  return { valid: true };
}

// ==============================================================================
// 2. Distributed Rate Limiters for Auth (Signup / Login / Reset)
//    Uses Upstash Redis -> Supabase PostgreSQL atomic RPC -> Bounded RAM fallback
// ==============================================================================

type AuthRateLimitKind = 'signup' | 'login' | 'reset';

const AUTH_LIMIT_CONFIG: Record<AuthRateLimitKind, { max: number; windowSeconds: number }> = {
  signup: { max: 3, windowSeconds: 15 * 60 },
  login: { max: 10, windowSeconds: 15 * 60 },
  reset: { max: 3, windowSeconds: 15 * 60 },
};

/**
 * Canonicalize email address:
 * - Strips `+subaddress` tags across all domains (`victim+123@example.com` -> `victim@example.com`)
 * - Strips dots in the local part for Gmail/Googlemail (`v.i.c.t.i.m@gmail.com` -> `victim@gmail.com`)
 * Defeats inbox-bombing and Gmail dot/plus alias bypasses on admin email protection.
 */
export function canonicalizeEmail(email: string): string {
  const clean = email
    .replace(/[\u200B-\u200D\uFEFF\u0000-\u001F\u007F]/g, '')
    .trim()
    .toLowerCase();
  const atIdx = clean.lastIndexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1).replace(/\.+$/, '');
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

export function hashEmailForRateLimit(email: string): string {
  return crypto.createHash('sha256').update(canonicalizeEmail(email)).digest('hex').slice(0, 24);
}

/**
 * Checks whether an email (including any Gmail dot / +alias / googlemail.com variant)
 * matches any configured ADMIN_EMAILS entry.
 */
export function isConfiguredAdminEmail(email: string): boolean {
  const targetCanonical = canonicalizeEmail(email);
  if (!targetCanonical) return false;
  const adminEmailsList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
  return adminEmailsList.some((adminEmail) => canonicalizeEmail(adminEmail) === targetCanonical);
}

/**
 * Enforces a constant minimum response latency + cryptographic jitter on failed auth attempts
 * to eliminate timing side-channel oracles (e.g., distinguishing invalid masterKey vs Supabase lookup).
 */
export async function applyAuthTimingFloor(
  startMs: number,
  minDelayMs: number = 300,
  jitterRangeMs: number = 140
): Promise<void> {
  const jitter = jitterRangeMs > 0 ? crypto.randomInt(0, jitterRangeMs + 1) : 0;
  const targetMs = minDelayMs + jitter;
  const elapsed = Date.now() - startMs;
  const remaining = targetMs - elapsed;
  if (remaining > 0) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
}

export async function checkAuthRateLimit(
  kind: AuthRateLimitKind,
  ip: string,
  email?: string
): Promise<boolean> {
  const cfg = AUTH_LIMIT_CONFIG[kind];
  const ipAllowed = await checkDistributedRateLimit(`auth:${kind}`, `ip:${ip}`, cfg.max, cfg.windowSeconds);
  if (!ipAllowed) return false;

  if (kind === 'signup') {
    // Additional daily signup cap per IP (10 accounts / 24h) to stop mass fake account spam
    const dailyAllowed = await checkDistributedRateLimit('auth:signup:day', `ip:${ip}`, 10, 24 * 60 * 60);
    if (!dailyAllowed) return false;
  }

  if (email) {
    const emailAllowed = await checkDistributedRateLimit(
      `auth:${kind}`,
      `email:${hashEmailForRateLimit(email)}`,
      cfg.max,
      cfg.windowSeconds
    );
    if (!emailAllowed) return false;
  }

  return true;
}

// ==============================================================================
// 3. Safe Redirect, Password Hygiene & Neutral Auth Helpers
// ==============================================================================

const COMMON_BREACHED_PASSWORDS = new Set<string>([
  '12345678',
  '123456789',
  '1234567890',
  '0987654321',
  '87654321',
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'qwerty12',
  'qwerty123',
  'qwerty1234',
  'qwertyui',
  'qwertyuiop',
  'asdfghjk',
  'asdfghjkl',
  'zxcvbnm1',
  '11111111',
  '22222222',
  '00000000',
  'admin123',
  'admin1234',
  'administrator',
  'letmein1',
  'letmein123',
  'welcome1',
  'welcome123',
  'iloveyou',
  'iloveyou1',
  'abc12345',
  'abcd1234',
  'zaq12wsx',
  'qazwsxedc',
  '1q2w3e4r',
  '1q2w3e4r5t',
  '1qaz2wsx',
  'passw0rd',
  'p@ssw0rd',
  'p@ssword',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'dragon12',
  'monkey12',
  'shadow12',
  'master12',
  'superman',
  'trustno1',
  'starwars',
  'whatever',
  'burnnote',
  'burnnote1',
  'burnnote123',
  'burnnote2026',
  'ukraine1',
  'ukraine123',
]);

export function validatePasswordStrengthForSignup(
  password: string,
  email?: string
): { valid: boolean; error?: string } {
  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return { valid: false, error: 'Пароль має містити щонайменше 8 символів.' };
  }
  const lower = trimmed.toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(lower)) {
    return {
      valid: false,
      error: 'Цей пароль занадто поширений і є у злитих базах. Оберіть надійніший пароль.',
    };
  }
  // Reject passwords composed of a single repeated character (e.g. "aaaaaaaa")
  if (/^(.)\1+$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Пароль занадто простий (однакові символи). Додайте різні літери, цифри або символи.',
    };
  }
  // Require at least 2 character classes for passwords shorter than 14 chars (long passphrases allowed)
  if (trimmed.length < 14) {
    let classes = 0;
    if (/[a-z]/.test(trimmed)) classes++;
    if (/[A-Z]/.test(trimmed)) classes++;
    if (/[0-9]/.test(trimmed)) classes++;
    if (/[^a-zA-Z0-9]/.test(trimmed)) classes++;
    if (classes < 2) {
      return {
        valid: false,
        error: 'Пароль має містити комбінацію з принаймні двох типів символів (літери, цифри або спецсимволи).',
      };
    }
  }
  // Reject password identical to email or email local-part
  if (email) {
    const cleanEmail = email.trim().toLowerCase();
    const localPart = cleanEmail.split('@')[0] || '';
    if (lower === cleanEmail || (localPart.length >= 4 && lower === localPart)) {
      return {
        valid: false,
        error: 'Пароль не може збігатися з вашою електронною поштою.',
      };
    }
  }
  return { valid: true };
}

export function sanitizeNextRedirectPath(rawNext: string | null | undefined): string {
  if (!rawNext || rawNext.length > 512) return '/';
  const trimmed = rawNext.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /%5c|%2f%2f/i.test(trimmed) ||
    trimmed.startsWith('/@')
  ) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, 'https://burnnote.invalid');
    const lowerPathname = parsed.pathname.toLowerCase();
    if (
      parsed.origin !== 'https://burnnote.invalid' ||
      !parsed.pathname.startsWith('/') ||
      parsed.pathname.startsWith('//') ||
      lowerPathname.startsWith('/auth/') ||
      lowerPathname === '/auth' ||
      lowerPathname.startsWith('/api/') ||
      lowerPathname === '/api'
    ) {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

export const NEUTRAL_SIGNUP_MESSAGE =
  'Якщо ця пошта ще не підтверджена, ми надіслали лист із посиланням для активації. Перевірте «Вхідні» та «Спам».';

export const NEUTRAL_RESET_MESSAGE =
  'Якщо акаунт із цією поштою існує, ми надіслали лист для відновлення пароля.';

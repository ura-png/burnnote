import crypto from 'crypto';
import dns from 'dns';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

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
// 2. Upstash Redis Rate Limiters for Auth (Signup / Login / Reset)
// ==============================================================================

type AuthRateLimitKind = 'signup' | 'login' | 'reset';

let authRedisClient: Redis | null = null;
const authLimiters: Partial<Record<AuthRateLimitKind, Ratelimit>> = {};
const authFallbackMap = new Map<string, { count: number; resetAt: number }>();

const AUTH_LIMIT_CONFIG: Record<AuthRateLimitKind, { max: number; windowStr: '15 m'; windowMs: number }> = {
  signup: { max: 5, windowStr: '15 m', windowMs: 15 * 60 * 1000 },
  login: { max: 10, windowStr: '15 m', windowMs: 15 * 60 * 1000 },
  reset: { max: 3, windowStr: '15 m', windowMs: 15 * 60 * 1000 },
};

function getAuthLimiter(kind: AuthRateLimitKind): Ratelimit | null {
  if (authLimiters[kind]) return authLimiters[kind]!;

  const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url || !token || url.includes('your-redis') || url.includes('placeholder')) {
    return null;
  }

  try {
    if (!authRedisClient) {
      authRedisClient = new Redis({ url, token, retry: false });
    }
    const cfg = AUTH_LIMIT_CONFIG[kind];
    const limiter = new Ratelimit({
      redis: authRedisClient,
      limiter: Ratelimit.slidingWindow(cfg.max, cfg.windowStr),
      prefix: `burnnote:rl:auth:${kind}`,
      analytics: false,
      timeout: 800,
    });
    authLimiters[kind] = limiter;
    return limiter;
  } catch {
    return null;
  }
}

export function hashEmailForRateLimit(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24);
}

export async function checkAuthRateLimit(
  kind: AuthRateLimitKind,
  ip: string,
  email?: string
): Promise<boolean> {
  const cfg = AUTH_LIMIT_CONFIG[kind];
  const identifiers = [`ip:${ip}`];
  if (email) {
    identifiers.push(`email:${hashEmailForRateLimit(email)}`);
  }

  const limiter = getAuthLimiter(kind);
  if (limiter) {
    try {
      for (const id of identifiers) {
        const { success } = await limiter.limit(id);
        if (!success) return false;
      }
      return true;
    } catch {
      // Fall through to in-memory limiter
    }
  }

  const now = Date.now();
  for (const id of identifiers) {
    const key = `${kind}:${id}`;
    const existing = authFallbackMap.get(key);
    if (!existing || now > existing.resetAt) {
      authFallbackMap.set(key, { count: 1, resetAt: now + cfg.windowMs });
    } else if (existing.count >= cfg.max) {
      return false;
    } else {
      existing.count += 1;
    }
  }
  return true;
}

// ==============================================================================
// 3. Safe Redirect & Neutral Auth Helpers
// ==============================================================================

export function sanitizeNextRedirectPath(rawNext: string | null | undefined): string {
  if (!rawNext) return '/';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  return trimmed;
}

export const NEUTRAL_SIGNUP_MESSAGE =
  'Якщо ця пошта ще не підтверджена, ми надіслали лист із посиланням для активації. Перевірте «Вхідні» та «Спам».';

export const NEUTRAL_RESET_MESSAGE =
  'Якщо акаунт із цією поштою існує, ми надіслали лист для відновлення пароля.';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import {
  applyAuthTimingFloor,
  checkAuthRateLimit,
  isConfiguredAdminEmail,
  validateRealEmailForSignup,
  validatePasswordStrengthForSignup,
  NEUTRAL_SIGNUP_MESSAGE,
} from '@/lib/auth-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';
import { getCanonicalAppOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed, shouldLogSecurityEvent } from '@/lib/rate-limit-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';

export const runtime = 'nodejs';

const signupSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
    password: z
      .string()
      .min(8, 'Пароль має містити щонайменше 8 символів.')
      .max(128, 'Пароль занадто довгий.')
      .refine((val) => val.trim().length >= 8, {
        message: 'Пароль не може складатися лише з пробілів.',
      }),
    // Hidden bot honeypot field
    website: z.string().max(128).optional().nullable(),
  })
  .strict();

function extractClientIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
}

function getAppBaseUrl(req: NextRequest): string {
  return getCanonicalAppOrigin(req);
}

export async function POST(req: NextRequest) {
  const startMs = Date.now();
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

  const clientIp = extractClientIp(req);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers: noStoreHeaders }
    );
  }

  if (!(req.headers.get('content-type') || '').includes('application/json')) {
    return NextResponse.json(
      { success: false, error: 'Content-Type must be application/json' },
      { status: 415, headers: noStoreHeaders }
    );
  }

  if (!isSupabaseAuthConfigured()) {
    return NextResponse.json(
      { success: false, error: 'Сервіс авторизації Supabase не налаштовано.' },
      { status: 503, headers: noStoreHeaders }
    );
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > 4096) {
    return NextResponse.json(
      { success: false, error: 'Запит занадто великий.' },
      { status: 413, headers: noStoreHeaders }
    );
  }

  let body: unknown;
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, 'utf8') > 4096) {
      return NextResponse.json(
        { success: false, error: 'Запит занадто великий.' },
        { status: 413, headers: noStoreHeaders }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { success: false, error: 'Невалідний JSON.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  if (hasForbiddenPrototypeKeys(body)) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json(
      { success: false, error: 'Заборонена структура запиту.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Некоректні дані.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const { email, password, website } = parsed.data;

  // 0B. Hidden Honeypot Bot Trap: real users never fill invisible `website` field
  if (website && website.trim().length > 0) {
    await recordThreatStrikeDistributed(clientIp, 'ADMIN_BREACH', true);
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`honeypot:signup:${clientIp}`, 3600_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: clientIp,
          action: 'HONEYPOT_BOT_FIELD',
          details: `Спрацювала прихована bot-пастка при реєстрації — IP ${clientIp} заблоковано на 24 год.`,
        }),
      ]);
    }
    return NextResponse.json(
      { success: false, error: 'Запит заблоковано системою безпеки (403).' },
      { status: 403, headers: noStoreHeaders }
    );
  }

  // 0C. Breached / low-entropy password hygiene check
  const passwordCheck = validatePasswordStrengthForSignup(password, email);
  if (!passwordCheck.valid) {
    return NextResponse.json(
      { success: false, error: passwordCheck.error || 'Оберіть надійніший пароль.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // 1. Distributed Rate Limit (anti-spam & anti-inbox-bombing: per IP + 24h cap + canonical per-email hash)
  const allowed = await checkAuthRateLimit('signup', clientIp, email);
  if (!allowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json(
      {
        success: false,
        rateLimited: true,
        error: 'Забагато спроб реєстрації. Спробуйте ще раз через 15 хвилин.',
      },
      { status: 429, headers: { ...noStoreHeaders, 'Retry-After': '900' } }
    );
  }

  // 2. Server-side real email verification: disposable domain block + DNS MX resolution
  const emailCheck = await validateRealEmailForSignup(email);
  if (!emailCheck.valid) {
    return NextResponse.json(
      { success: false, error: emailCheck.error || 'Недійсна електронна адреса.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // 3. Protect ADMIN_EMAILS (including Gmail dot / +alias / googlemail variants) from unverified pre-registration
  //    Equalize latency with timing floor so attackers cannot time-enumerate ADMIN_EMAILS
  if (isConfiguredAdminEmail(email)) {
    await applyAuthTimingFloor(startMs, 260, 140);
    return NextResponse.json(
      {
        success: true,
        needsEmailVerification: true,
        message: NEUTRAL_SIGNUP_MESSAGE,
      },
      { status: 200, headers: noStoreHeaders }
    );
  }

  // 4. Standard Supabase Auth signUp with mandatory email confirmation (NEVER force email_confirm: true on public signup;
  //    prevents Account Pre-Hijacking, OAuth auto-linking takeover, and unverified admin email claims).
  const supabase = createSupabaseServerClient();
  const appBase = getAppBaseUrl(req);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${appBase}/auth/callback`,
    },
  });

  if (error) {
    // Anti-enumeration: if the user already exists, return the exact same neutral success response
    const msg = (error.message || '').toLowerCase();
    if (msg.includes('already registered') || msg.includes('already exists') || error.status === 422) {
      return NextResponse.json(
        {
          success: true,
          needsEmailVerification: true,
          message: NEUTRAL_SIGNUP_MESSAGE,
        },
        { status: 200, headers: noStoreHeaders }
      );
    }

    if (error.status === 429 || msg.includes('rate limit')) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Перевищено ліміт відправки листів підтвердження. Скористайтеся кнопкою «Продовжити з Google» або спробуйте пізніше.',
        },
        { status: 429, headers: noStoreHeaders }
      );
    }

    return NextResponse.json(
      { success: false, error: 'Не вдалося завершити реєстрацію. Спробуйте пізніше.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  // Note: When `email_confirm` is enabled in Supabase and email already exists,
  // Supabase returns a synthetic user with empty `identities: []` to prevent enumeration.
  const emailConfirmed = Boolean(data.user?.email_confirmed_at);

  if (isSupabaseConfigured() && data.user && (data.user.identities?.length ?? 0) > 0) {
    await Promise.allSettled([
      supabaseAdmin.from('security_logs').insert({
        ip_address: clientIp,
        action: 'USER_REGISTERED',
        details: 'Реєстрація нового користувача через Supabase Auth (очікує підтвердження пошти).',
      }),
    ]);
  }

  return NextResponse.json(
    {
      success: true,
      needsEmailVerification: !emailConfirmed,
      message: NEUTRAL_SIGNUP_MESSAGE,
    },
    { status: 200, headers: noStoreHeaders }
  );
}

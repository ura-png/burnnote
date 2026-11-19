import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import {
  checkAuthRateLimit,
  validateRealEmailForSignup,
  NEUTRAL_SIGNUP_MESSAGE,
} from '@/lib/auth-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';

export const runtime = 'nodejs';

const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
  password: z
    .string()
    .min(8, 'Пароль має містити щонайменше 8 символів.')
    .max(128, 'Пароль занадто довгий.'),
});

function extractClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

function getAppBaseUrl(req: NextRequest): string {
  const origin = req.nextUrl.origin.replace(/\/+$/, '');
  const hostname = req.nextUrl.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return origin;
  }
  const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && (configured.startsWith('https://') || configured.startsWith('http://'))) {
    return configured;
  }
  return origin;
}

export async function POST(req: NextRequest) {
  const noStoreHeaders: Record<string, string> = {
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };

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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Невалідний JSON.' },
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

  const { email, password } = parsed.data;
  const clientIp = extractClientIp(req);

  // 1. Upstash Rate Limit (anti-spam signup protection: 5 req / 15 min)
  const allowed = await checkAuthRateLimit('signup', clientIp);
  if (!allowed) {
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

  // 3. Call Supabase Auth signUp with email confirmation callback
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
          error: 'Перевищено ліміт відправки листів. Спробуйте трохи пізніше.',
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
  // In both cases we return the identical neutral response!
  const emailConfirmed = Boolean(data.user?.email_confirmed_at);

  if (isSupabaseConfigured() && data.user && (data.user.identities?.length ?? 0) > 0) {
    supabaseAdmin
      .from('security_logs')
      .insert({
        ip_address: clientIp,
        action: 'USER_REGISTERED',
        details: `Реєстрація Supabase Auth (email verification pending).`,
      })
      .then(() => {}, () => {});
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

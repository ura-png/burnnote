import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSupabaseServerClient,
  isSupabaseAuthConfigured,
} from '@/lib/supabase-server';
import { applyAuthTimingFloor, checkAuthRateLimit } from '@/lib/auth-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed, shouldLogSecurityEvent } from '@/lib/rate-limit-server';
import { resolveEffectiveSubscriptionFromDb, planSlugToPlanType } from '@/lib/billing-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { UserSession } from '@/lib/auth-and-subscription';

export const runtime = 'nodejs';

const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
    password: z.string().min(1, 'Введіть пароль.').max(128),
  })
  .strict();

function extractClientIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Некоректні дані.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const { email, password } = parsed.data;

  // 1. Distributed Rate Limit (anti-bruteforce: 10 req / 15 min per IP + per email hash)
  const allowed = await checkAuthRateLimit('login', clientIp, email);
  if (!allowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    if (isSupabaseConfigured() && shouldLogSecurityEvent(`auth:login:rl:${clientIp}`, 60_000)) {
      await Promise.allSettled([
        supabaseAdmin.from('security_logs').insert({
          ip_address: clientIp,
          action: 'BRUTEFORCE_ATTEMPT',
          details: 'Перевищено ліміт спроб входу в акаунт (Auth 429).',
        }),
      ]);
    }

    return NextResponse.json(
      {
        success: false,
        rateLimited: true,
        error: 'Забагато невдалих спроб входу. Зачекайте 15 хвилин.',
      },
      { status: 429, headers: { ...noStoreHeaders, 'Retry-After': '900' } }
    );
  }

  // 2. Authenticate with Supabase Auth (strictly requires confirmed email — never auto-confirms unverified accounts)
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data?.user) {
    const msg = (error?.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      await applyAuthTimingFloor(startMs, 220, 130);
      return NextResponse.json(
        {
          success: false,
          emailNotConfirmed: true,
          error: 'Електронну пошту ще не підтверджено. Перевірте лист або увійдіть через Google.',
        },
        { status: 403, headers: noStoreHeaders }
      );
    }

    // Neutral message + timing-floor equalizer to eliminate credential timing side-channels
    await applyAuthTimingFloor(startMs, 220, 130);
    return NextResponse.json(
      {
        success: false,
        error:
          'Невірний email або пароль. Якщо ви реєструвалися через Google — натисніть «Продовжити з Google».',
      },
      { status: 401, headers: noStoreHeaders }
    );
  }

  const authUser = data.user;
  const emailConfirmed = Boolean(authUser.email_confirmed_at);
  const dbSub = await resolveEffectiveSubscriptionFromDb({ userId: authUser.id });
  const effectivePlan = emailConfirmed && dbSub.isActive ? planSlugToPlanType(dbSub.plan) : 'FREE';

  const effectiveStatus: 'ACTIVE' | 'EXPIRED' | 'CANCELLED' = dbSub.isActive
    ? 'ACTIVE'
    : dbSub.status === 'cancelled'
    ? 'CANCELLED'
    : dbSub.status === 'expired'
    ? 'EXPIRED'
    : 'ACTIVE';

  const session: UserSession = {
    id: authUser.id,
    email: authUser.email || email,
    emailConfirmed,
    authProvider:
      typeof authUser.app_metadata?.provider === 'string'
        ? authUser.app_metadata.provider
        : 'email',
    plan: effectivePlan,
    subscriptionStatus: effectiveStatus,
    planExpiresAt: dbSub.expiresAt,
    billingCycle: 'MONTHLY',
    credits: effectivePlan !== 'FREE' ? 999999 : 50,
  };

  if (isSupabaseConfigured()) {
    await Promise.allSettled([
      supabaseAdmin.from('security_logs').insert({
        ip_address: clientIp,
        action: 'USER_LOGIN',
        details: `Успішний вхід користувача через Supabase Auth [${effectivePlan}].`,
      }),
    ]);
  }

  // Security Boundary: Regular email/password login NEVER silently issues an Admin Console session cookie.
  // Admin privileges can ONLY be unlocked explicitly via `/security/gate` with ADMIN_SECRET_KEY (+ TOTP if configured).
  return NextResponse.json(
    { success: true, user: session },
    { status: 200, headers: noStoreHeaders }
  );
}

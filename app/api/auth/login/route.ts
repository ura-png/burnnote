import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSupabaseServerClient,
  isSupabaseAuthConfigured,
  isSupabaseUserAdmin,
} from '@/lib/supabase-server';
import { checkAuthRateLimit } from '@/lib/auth-server';
import { extractClientIpFromHeaders, isIpAllowedForAdmin } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed, shouldLogSecurityEvent } from '@/lib/rate-limit-server';
import { resolveEffectiveSubscriptionFromDb, planSlugToPlanType } from '@/lib/billing-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import { UserSession } from '@/lib/auth-and-subscription';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  signAdminSession,
} from '@/lib/crypto-server';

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
      supabaseAdmin
        .from('security_logs')
        .insert({
          ip_address: clientIp,
          action: 'BRUTEFORCE_ATTEMPT',
          details: 'Перевищено ліміт спроб входу в акаунт (Auth 429).',
        })
        .then(() => {}, () => {});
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

  // 2. Authenticate with Supabase Auth
  const supabase = createSupabaseServerClient();
  let { data, error } = await supabase.auth.signInWithPassword({ email, password });

  // If an older account was left unconfirmed due to Supabase free SMTP limits, confirm & retry once
  if (error && (error.message || '').toLowerCase().includes('email not confirmed') && isSupabaseConfigured()) {
    try {
      const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const targetUser = listData?.users?.find((u) => (u.email || '').toLowerCase() === email.toLowerCase());
      if (targetUser) {
        await supabaseAdmin.auth.admin.updateUserById(targetUser.id, { email_confirm: true });
        const retryRes = await supabase.auth.signInWithPassword({ email, password });
        data = retryRes.data;
        error = retryRes.error;
      }
    } catch {}
  }

  if (error || !data?.user) {
    const msg = (error?.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      return NextResponse.json(
        {
          success: false,
          emailNotConfirmed: true,
          error: 'Електронну пошту ще не підтверджено. Перевірте лист або надішліть його повторно.',
        },
        { status: 403, headers: noStoreHeaders }
      );
    }

    // Neutral message with a helpful hint if the user registered via Google OAuth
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
    supabaseAdmin
      .from('security_logs')
      .insert({
        ip_address: clientIp,
        action: 'USER_LOGIN',
        details: `Успішний вхід користувача через Supabase Auth [${effectivePlan}].`,
      })
      .then(() => {}, () => {});
  }

  const response = NextResponse.json(
    { success: true, user: session },
    { status: 200, headers: noStoreHeaders }
  );

  const totpRequired = Boolean((process.env.ADMIN_TOTP_SECRET || '').trim());
  if (!totpRequired && emailConfirmed && isSupabaseUserAdmin(authUser) && isIpAllowedForAdmin(clientIp)) {
    const adminToken = signAdminSession({
      adminId: authUser.id,
      email: authUser.email || email,
      mfaVerified: false,
      ip: clientIp,
    });
    response.cookies.set(ADMIN_SESSION_COOKIE, adminToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: ADMIN_SESSION_TTL_SECONDS,
    });
  }

  return response;
}

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase-admin';
import {
  applyAuthTimingFloor,
  checkAuthRateLimit,
  isConfiguredAdminEmail,
  NEUTRAL_SIGNUP_MESSAGE,
} from '@/lib/auth-server';
import { hasForbiddenPrototypeKeys } from '@/lib/validations';
import { getCanonicalAppOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed, recordThreatStrikeDistributed } from '@/lib/rate-limit-server';

export const runtime = 'nodejs';

const resendSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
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
      { success: false, error: 'Сервіс авторизації не налаштовано.' },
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

  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Некоректна пошта.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const allowed = await checkAuthRateLimit('reset', clientIp, parsed.data.email);
  if (!allowed) {
    await recordThreatStrikeDistributed(clientIp, 'RATE_LIMIT');
    return NextResponse.json(
      { success: false, error: 'Забагато запитів. Спробуйте через 15 хвилин.' },
      { status: 429, headers: { ...noStoreHeaders, 'Retry-After': '900' } }
    );
  }

  // Never send verification emails for configured Admin emails (including Gmail dot/+alias variants) or role==='admin'
  let suppressForAdmin = isConfiguredAdminEmail(parsed.data.email);
  if (!suppressForAdmin && isSupabaseConfigured()) {
    try {
      const { data: prof } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('email', parsed.data.email.toLowerCase())
        .maybeSingle();
      if (prof?.id) {
        const { data: adminUserData } = await supabaseAdmin.auth.admin.getUserById(prof.id);
        if (adminUserData?.user?.app_metadata?.role === 'admin') {
          suppressForAdmin = true;
        }
      }
    } catch {}
  }

  if (suppressForAdmin) {
    await applyAuthTimingFloor(startMs, 260, 140);
    return NextResponse.json(
      { success: true, message: NEUTRAL_SIGNUP_MESSAGE },
      { status: 200, headers: noStoreHeaders }
    );
  }

  try {
    const supabase = createSupabaseServerClient();
    await supabase.auth.resend({
      type: 'signup',
      email: parsed.data.email,
      options: {
        emailRedirectTo: `${getAppBaseUrl(req)}/auth/callback`,
      },
    });
  } catch {
    // Always return neutral response to avoid leaking account existence
  }

  return NextResponse.json(
    { success: true, message: NEUTRAL_SIGNUP_MESSAGE },
    { status: 200, headers: noStoreHeaders }
  );
}

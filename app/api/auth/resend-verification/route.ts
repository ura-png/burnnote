import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { checkAuthRateLimit, NEUTRAL_SIGNUP_MESSAGE } from '@/lib/auth-server';
import { getCanonicalAppOrigin } from '@/lib/app-url';
import { extractClientIpFromHeaders } from '@/lib/client-ip';
import { isIpBlockedDistributed } from '@/lib/rate-limit-server';

export const runtime = 'nodejs';

const resendSchema = z.object({
  email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
});

function extractClientIp(req: NextRequest): string {
  return extractClientIpFromHeaders(req.headers);
}

function getAppBaseUrl(req: NextRequest): string {
  return getCanonicalAppOrigin(req);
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
      { success: false, error: 'Сервіс авторизації не налаштовано.' },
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

  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Некоректна пошта.' },
      { status: 400, headers: noStoreHeaders }
    );
  }

  const clientIp = extractClientIp(req);
  if (await isIpBlockedDistributed(clientIp)) {
    return NextResponse.json(
      { success: false, error: 'Доступ із цієї IP-адреси обмежено системою безпеки (403).' },
      { status: 403, headers: noStoreHeaders }
    );
  }
  const allowed = await checkAuthRateLimit('reset', clientIp, parsed.data.email);
  if (!allowed) {
    return NextResponse.json(
      { success: false, error: 'Забагато запитів. Спробуйте через 15 хвилин.' },
      { status: 429, headers: { ...noStoreHeaders, 'Retry-After': '900' } }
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

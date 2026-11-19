import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient, isSupabaseAuthConfigured } from '@/lib/supabase-server';
import { checkAuthRateLimit, NEUTRAL_SIGNUP_MESSAGE } from '@/lib/auth-server';

export const runtime = 'nodejs';

const resendSchema = z.object({
  email: z.string().trim().toLowerCase().email('Введіть коректну електронну пошту.').max(254),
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

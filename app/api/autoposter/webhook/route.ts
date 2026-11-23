import { NextRequest, NextResponse } from 'next/server';
import { safeTimingCompare } from '@/lib/crypto-server';
import { handleTelegramWebhookUpdate } from '@/lib/autoposter-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  const receivedSecret = (req.headers.get('x-telegram-bot-api-secret-token') || '').trim();

  if (!expectedSecret || !receivedSecret || !safeTimingCompare(receivedSecret, expectedSecret)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const update = (await req.json()) as Record<string, unknown>;
    await handleTelegramWebhookUpdate(update);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error('[autoposter/webhook] Error:', err);
    // Return 200 so Telegram doesn't infinitely retry a malformed update
    return NextResponse.json({ ok: true, handled: false }, { status: 200 });
  }
}

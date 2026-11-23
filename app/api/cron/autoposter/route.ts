import { NextRequest, NextResponse } from 'next/server';
import { safeTimingCompare } from '@/lib/crypto-server';
import { runAutoposterCycle } from '@/lib/autoposter-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorizedCron(req: NextRequest): boolean {
  const auth = req.headers.get('authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!bearer || !cronSecret) return false;
  return safeTimingCompare(bearer, cronSecret);
}

async function handleCron(req: NextRequest) {
  const noStore = { 'Cache-Control': 'no-store' };
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401, headers: noStore });
  }

  try {
    const result = await runAutoposterCycle({ trigger: 'schedule' });
    return NextResponse.json(
      { ok: true, ...result, timestamp: new Date().toISOString() },
      { status: 200, headers: noStore }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[cron/autoposter] Error:', message);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: noStore }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  ADMIN_SESSION_COOKIE,
  safeTimingCompare,
  verifyAdminSession,
} from '@/lib/crypto-server';
import { cleanupExpiredNotesAndFiles } from '@/lib/storage-server';

function isAuthorizedCronOrAdmin(req: NextRequest): boolean {
  // 1. Check Authorization: Bearer <CRON_SECRET | ADMIN_SECRET_KEY> (used by Vercel Cron / schedulers)
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const adminSecret = (process.env.ADMIN_SECRET_KEY || '').trim();

  if (bearer) {
    if (cronSecret && safeTimingCompare(bearer, cronSecret)) return true;
    if (adminSecret && safeTimingCompare(bearer, adminSecret)) return true;
  }

  // 2. Check signed 2h HttpOnly Admin Session cookie
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
    const session = verifyAdminSession(token);
    if (session && session.role === 'admin') return true;
  } catch {}

  return false;
}

async function handleCleanup(req: NextRequest) {
  if (!isAuthorizedCronOrAdmin(req)) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const result = await cleanupExpiredNotesAndFiles();
  return NextResponse.json(
    {
      success: true,
      ...result,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(req: NextRequest) {
  return handleCleanup(req);
}

export async function POST(req: NextRequest) {
  return handleCleanup(req);
}

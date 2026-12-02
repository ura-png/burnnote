import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Public, Zero-PII Trust & Cryptographic Posture Endpoint (`GET /api/trust/status`)
 * - Performs 0 database queries (immune to DB-exhaustion DoS).
 * - Exposes only non-sensitive protocol specifications so the Trust Center (`/trust`)
 *   can inspect real live HTTP security headers returned by this origin.
 */
export async function GET() {
  return NextResponse.json(
    {
      status: 'operational',
      protocol: {
        noteEnvelope: 'v4 (AES-256-GCM + AAD + CSPRNG Length-Hiding Padding)',
        fileEnvelope: 'BNF4 (Binary AES-256-GCM + AAD)',
        keyDelivery: 'RFC 3986 URL #fragment (client-only, never sent in HTTP)',
        passwordKdf: 'PBKDF2-HMAC-SHA256 (600,000 iterations + 16-byte per-note salt)',
        destruction: 'Atomic PostgreSQL DELETE (FOR UPDATE) + immediate Storage blob wipe',
      },
      disclosure: '/.well-known/security.txt',
      checkedAt: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}

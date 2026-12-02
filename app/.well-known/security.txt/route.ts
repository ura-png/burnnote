import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

/**
 * RFC 9116 Security Disclosure Policy (`/.well-known/security.txt`)
 * Audited by Hardenize, Mozilla Observatory, ImmuniWeb & responsible security researchers.
 */
export async function GET() {
  const body = [
    '# BurnNote Zero-Knowledge Security Disclosure Policy (RFC 9116)',
    'Contact: mailto:burnnote.support@proton.me',
    'Contact: mailto:burnnote7@gmail.com',
    'Expires: 2027-12-31T23:59:59.000Z',
    'Preferred-Languages: uk, en, pl, de',
    'Canonical: https://burnnote-vault.vercel.app/.well-known/security.txt',
    'Policy: https://burnnote-vault.vercel.app/trust',
    '',
  ].join('\n');

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}

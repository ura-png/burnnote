import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'BurnNote — Zero-Knowledge Self-Destructing Notes & Encrypted .env Sharing';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#1B1B1B',
          color: '#FFFFFF',
          padding: '64px 72px',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Top Row: Brand & Status */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '10px',
                backgroundColor: '#F1F1F1',
                color: '#111111',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px',
                fontWeight: 700,
              }}
            >
              B
            </div>
            <span style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.02em' }}>
              BurnNote
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid #3A3A3A',
              backgroundColor: '#262626',
              fontSize: '16px',
              color: '#90CA90',
              fontFamily: 'monospace',
            }}
          >
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '999px',
                backgroundColor: '#64AF4C',
              }}
            />
            <span>AES-256-GCM v4 · ZERO-KNOWLEDGE</span>
          </div>
        </div>

        {/* Center Headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '980px' }}>
          <div
            style={{
              fontSize: '58px',
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: '-0.03em',
              color: '#FFFFFF',
            }}
          >
            Self-destructing secrets that burn forever after reading.
          </div>
          <div
            style={{
              fontSize: '24px',
              lineHeight: 1.4,
              color: '#9E9E9E',
            }}
          >
            Share passwords, API keys, .env files, and encrypted attachments up to 250 MB.
            Encrypted locally in your browser — our servers never see your key.
          </div>
        </div>

        {/* Bottom Architectural Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #333333',
            paddingTop: '24px',
            fontSize: '18px',
            color: '#9E9E9E',
            fontFamily: 'monospace',
          }}
        >
          <span>#key= client-only · PBKDF2-600k · Atomic DELETE · 0 Ad Trackers</span>
          <span style={{ color: '#FFFFFF' }}>burnnote-vault.vercel.app</span>
        </div>
      </div>
    ),
    { ...size }
  );
}

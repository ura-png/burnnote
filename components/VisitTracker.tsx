'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Zero-cookie, privacy-first visit tracker.
 * Fires once per path per browser tab session; never logs note IDs or URL #fragments.
 */
export default function VisitTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith('/security')) return;

    const safePath = pathname.startsWith('/n/') ? '/n/[note]' : pathname;
    const sessionKey = `bn_v_${safePath}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
      sessionStorage.setItem(sessionKey, '1');
    } catch {}

    let utmSource = '';
    try {
      const params = new URLSearchParams(window.location.search);
      utmSource = params.get('utm_source') || params.get('ref') || '';
    } catch {}

    const referrer = typeof document !== 'undefined' ? document.referrer || '' : '';

    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path: safePath,
        utm_source: utmSource,
        referrer,
      }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}

import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BurnNote — Zero-Knowledge Self-Destructing Notes',
    short_name: 'BurnNote',
    description:
      'Client-side AES-256-GCM encrypted self-destructing notes and files. Zero server knowledge.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F8F4ED',
    theme_color: '#15110C',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/favicon.ico',
        sizes: '32x32',
        type: 'image/x-icon',
      },
    ],
  };
}

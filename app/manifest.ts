import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BurnNote — Zero-Knowledge Self-Destructing Notes',
    short_name: 'BurnNote',
    description:
      'Client-side AES-256-GCM encrypted self-destructing notes and files. Zero server knowledge.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F5F5F2',
    theme_color: '#111110',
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

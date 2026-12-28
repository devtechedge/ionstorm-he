import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'IONSTORM: SKYFRONT',
    short_name: 'IONSTORM',
    description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse.',
    start_url: '/',
    scope: '/',
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    // Combat needs landscape controls; the title screen still adapts to any viewport in a browser.
    orientation: 'landscape',
    lang: 'en',
    categories: ['games', 'action'],
    background_color: '#081221',
    theme_color: '#081221',
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

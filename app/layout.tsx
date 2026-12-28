import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

// Self-hosted variable fonts: the build never depends on fetching Google Fonts.
const oxanium = localFont({
  src: './fonts/oxanium.woff2',
  weight: '400 700',
  style: 'normal',
  variable: '--font-oxanium',
  display: 'swap',
});

const manrope = localFont({
  src: './fonts/manrope.woff2',
  weight: '400 700',
  style: 'normal',
  variable: '--font-manrope',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono.woff2',
  weight: '400 700',
  style: 'normal',
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#081221',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse. Own the storm. Break the formation.',
  applicationName: 'IONSTORM: SKYFRONT',
  category: 'games',
  creator: 'Dev M',
  publisher: 'Dev M',
  keywords: ['fighter jet game', 'browser game', 'three.js', 'webgl', 'pwa', 'flight simulator', 'arcade'],
  alternates: {
    canonical: '/',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'IONSTORM',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
    other: [{ rel: 'icon', url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
  },
  openGraph: {
    title: 'IONSTORM: SKYFRONT',
    description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse. Own the storm. Break the formation.',
    type: 'website',
    url: '/',
    siteName: 'IONSTORM: SKYFRONT',
    images: [
      {
        url: '/social-preview.png',
        width: 1280,
        height: 640,
        type: 'image/png',
        alt: 'IONSTORM: SKYFRONT title screen over the Veyra Expanse',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'IONSTORM: SKYFRONT',
    description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse.',
    images: ['/social-preview.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${oxanium.variable} ${manrope.variable} ${jetbrainsMono.variable}`}>
      <body className="font-body bg-[#081221] text-[#eef4fa] antialiased" data-state="title" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}

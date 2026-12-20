import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Manrope, Oxanium } from 'next/font/google';
import './globals.css';

const oxanium = Oxanium({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-oxanium',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#081221',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'IONSTORM: SKYFRONT',
  description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse. Own the storm. Break the formation.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'IONSTORM',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'IONSTORM: SKYFRONT',
    description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse. Own the storm. Break the formation.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'IONSTORM: SKYFRONT',
    description: 'High-speed first-person 3D fighter jet combat above the Veyra Expanse.',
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

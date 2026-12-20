import type {NextConfig} from 'next';

const securityHeaders = [
  {key: 'X-Content-Type-Options', value: 'nosniff'},
  {key: 'X-Frame-Options', value: 'DENY'},
  {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), gyroscope=(self), accelerometer=(self), gamepad=(self), fullscreen=(self)',
  },
];

// Next.js injects inline bootstrap scripts and styles, so inline stays allowed;
// everything else is restricted to the origin. Applied in production only,
// because the dev server needs eval and a websocket for HMR.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // `standalone` is only useful for self-hosted output; Vercel builds its own serverless output.
  ...(process.env.VERCEL ? {} : { output: 'standalone' as const }),
  async headers() {
    const headers = [...securityHeaders];
    if (process.env.NODE_ENV === 'production') {
      headers.push({key: 'Content-Security-Policy', value: contentSecurityPolicy});
    }
    return [{source: '/:path*', headers}];
  },
};

export default nextConfig;

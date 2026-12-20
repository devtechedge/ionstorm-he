import type {NextConfig} from 'next';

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
};

export default nextConfig;

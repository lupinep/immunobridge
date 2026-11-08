/** @type {import('next').NextConfig} */

// Where the API runs. Set BACKEND_URL when building for production
// (e.g. https://immunobridge-api.onrender.com); it is baked in at build time.
// 127.0.0.1 rather than "localhost": Node 18+ resolves localhost to IPv6 (::1)
// first, while uvicorn listens on IPv4 only, so the proxy would be refused.
const BACKEND = (process.env.BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The microphone is used by this site only; nothing else is allowed.
  { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

const nextConfig = {
  // A separate folder lets you test a build (NEXT_DIST_DIR=.next-build) while
  // `next dev` keeps using `.next`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Netlify/Vercel need the default output; Docker/VPS can opt in to standalone.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),
  poweredByHeader: false,
  // Don't generate AGENTS.md (notes for AI coding tools) when running `next dev`.
  agentRules: false,
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${BACKEND}/api/:path*` },
      { source: '/static/:path*', destination: `${BACKEND}/static/:path*` },
    ];
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The service worker must always be re-checked so updates reach phones.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

module.exports = nextConfig;

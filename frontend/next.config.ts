import type { NextConfig } from "next";

// Hosted without nginx (e.g. Vercel): proxy the API through the web origin so cookies stay
// first-party. Unset in Docker, where nginx routes /api itself, and ignored in demo mode
// (DEMO_API=1), where app/api/v1 serves sample data instead.
const apiProxyUrl = process.env.DEMO_API === "1" ? undefined : process.env.API_PROXY_URL;

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // Vercel restores the previous build's cache, and with it Turbopack once shipped an old
    // globals.css with new pages (2026-12-22: no background on the phone tab bar). Build clean.
    turbopackFileSystemCacheForBuild: false,
  },
  async rewrites() {
    return apiProxyUrl
      ? [{ source: "/api/:path*", destination: `${apiProxyUrl}/api/:path*` }]
      : [];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

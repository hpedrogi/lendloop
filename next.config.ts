import type { NextConfig } from "next";

// Listing photos come from Convex storage. Allowing only this deployment's
// storage path keeps the image optimizer from fetching arbitrary hosts.
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;

// A local Convex backend (`npx convex dev` in local mode) serves files from
// 127.0.0.1, which the optimizer refuses by default as SSRF protection. It is
// lifted only in that case, and remotePatterns still pins the storage path; a
// cloud deployment has a public host and keeps the protection.
const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];
const isLocalConvex =
  convexUrl !== undefined && LOOPBACK_HOSTS.includes(new URL(convexUrl).hostname);

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: {
    remotePatterns: convexUrl === undefined ? [] : [new URL(`${convexUrl}/api/storage/**`)],
    dangerouslyAllowLocalIP: isLocalConvex,
  },
  partialPrefetching: true,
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

import type { NextConfig } from "next";
import createBundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = createBundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  output: process.env.STANDALONE === "true" ? "standalone" : undefined,
  reactStrictMode: false,
  productionBrowserSourceMaps: false,
  poweredByHeader: false,
  typescript: {
    // Keep ignoring pre-existing build-time type issues when bundling
    ignoreBuildErrors: true,
  },
  experimental: {
    cpus: 4,
    workerThreads: false,
    optimizePackageImports: ["lucide-react", "framer-motion", "date-fns"],
  },
  turbopack: {
    resolveAlias: {
      fs: { browser: false },
      path: { browser: false },
      crypto: { browser: false },
    },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 86400,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/admin",
        destination: "/master",
        permanent: true,
      },
      {
        source: "/watchlist",
        destination: "/library",
        permanent: true,
      },
      {
        source: "/watch/:id",
        destination: "/play/:id",
        permanent: true,
      },
      {
        source: "/donghua-watch/:id",
        destination: "/play/:id?source=donghua&audio=cn",
        permanent: true,
      },
      {
        source: "/hindi-watch/:id",
        destination: "/play/:id?audio=hi",
        permanent: true,
      },
      {
        source: "/drama-watch/:id",
        destination: "/stream/:id",
        permanent: true,
      },
      {
        source: "/movies-watch/:id",
        destination: "/stream/:id?type=movie",
        permanent: true,
      },
      {
        source: "/kagemi",
        destination: "/kageplay",
        permanent: true,
      },
      {
        source: "/experiments/portal",
        destination: "/kageplay",
        permanent: true,
      },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);

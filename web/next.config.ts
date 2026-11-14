import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // MOTIVE pages are per-user and cookie-gated; classic dynamic rendering is the right default for the MVP.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite", "@electric-sql/pglite-pgvector", "sharp", "pg"],
  images: { unoptimized: true },
  // ABITUS ID: /@handle is the public address of a profile
  async rewrites() {
    return [{ source: "/@:handle", destination: "/u/:handle" }];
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

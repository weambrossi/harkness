import type { NextConfig } from "next";

// Cache Components is off on purpose: every page reads the SQLite database,
// and that data must always be fresh. Pages opt into dynamic rendering.
const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (see Dockerfile).
  output: "standalone",
  // Native module; keep it out of the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    // Pin the root to this repo (a stray lockfile in a parent folder confuses detection).
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import type { NextConfig } from "next";

// Cache Components is off on purpose: Harkness reads a local SQLite database
// on nearly every page, and that data must always be fresh. Pages that read
// the database opt into dynamic rendering (see app/(app)/layout.tsx).
const nextConfig: NextConfig = {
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

import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
      // `server-only` throws outside the react-server condition; tests run in
      // plain Node, so stub it. The real guard still applies in Next builds.
      "server-only": path.resolve(__dirname, "test/server-only-stub.ts"),
    },
  },
  test: {
    // Component tests opt in with `// @vitest-environment jsdom`.
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    // `factory/` has its own test runner (`npm run verify` in that folder).
    exclude: ["**/node_modules/**", ".next", "data", ".claude", "factory"],
    env: { AI_MOCK: "1" },
  },
});

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    // `next build` copies sources into .next/standalone, so without this the
    // suite runs every test twice — once against a stale build artifact that
    // fails whenever the source has moved on.
    exclude: ["**/node_modules/**", "**/dist/**", ".next/**", "packages/*/dist/**"],
  },
});

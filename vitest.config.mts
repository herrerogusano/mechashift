import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Solo pruebas unitarias. Las E2E (`*.spec.ts`) las ejecuta Playwright.
    include: ["src/**/*.test.ts", "tests/e2e/utils/**/*.test.ts"],
  },
});

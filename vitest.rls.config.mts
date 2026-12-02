import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Prueba de RLS contra el proyecto real de Supabase (`npm run test:rls`).
 * Separada de `npm test`: necesita red y las variables de sus dos usuarios; sin
 * ellas, la prueba se omite y lo avisa por la salida de error.
 */

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/rls/**/*.rls.test.ts"],
    reporters: ["verbose"],
    // Las pruebas comparten datos de los mismos usuarios: en serie.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

import { defineConfig, devices } from "@playwright/test";

/**
 * Argumentos de Chromium para tener WebGL en modo sin interfaz.
 *
 * Chromium sin interfaz no usa la GPU, así que WebGL depende del rasterizador
 * por software SwiftShader. Se habilita de forma explícita para que la escena
 * se renderice igual en Windows (local) y en Linux (CI), con o sin GPU:
 *
 * - `--use-gl=angle`: WebGL se implementa sobre ANGLE.
 * - `--use-angle=swiftshader`: ANGLE usa SwiftShader (Vulkan por software)
 *   como backend, en lugar de la GPU del sistema.
 * - `--enable-unsafe-swiftshader`: desde Chrome 137 el recurso automático a
 *   SwiftShader para WebGL está retirado; esta opción lo permite de nuevo.
 * - `--ignore-gpu-blocklist`: evita que la lista de bloqueo de GPU desactive
 *   WebGL en máquinas virtuales como las del CI.
 *
 * Los mismos argumentos funcionan en Windows y en Linux; no hace falta
 * distinguir por plataforma.
 */
export const WEBGL_SOFTWARE_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
] as const;

const PORT = 3100;
const externalBaseUrl = process.env.BASE_URL;
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${PORT}`;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  // SwiftShader rasteriza en la CPU con varios hilos por navegador: con más de
  // un worker los navegadores compiten por la CPU y la suite tarda más (medido
  // en local: 30 s con 1 worker, 49 s con 2 y 80 s con 4) y se acerca a los
  // tiempos límite. Se ejecuta en serie en local y en el CI. Con `fullyParallel`
  // y un solo worker las pruebas siguen en serie, pero `--shard` reparte pruebas
  // sueltas (no archivos enteros) entre los trabajos del CI.
  fullyParallel: true,
  workers: 1,
  forbidOnly: isCI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      args: [...WEBGL_SOFTWARE_ARGS],
    },
  },
  // Las pruebas de los siete acabados y de los colores por zona son de escritorio
  // (`acabados.spec.ts` y `*-escritorio.spec.ts`); las de móvil emulado, de tres
  // acabados y de la interfaz táctil (`*-movil.spec.ts`). El resto se ejecuta en los dos.
  projects: [
    {
      name: "escritorio",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: "**/*-movil.spec.ts",
    },
    {
      name: "movil",
      // Perfil de teléfono con Chromium (viewport, densidad, táctil y agente móvil).
      use: { ...devices["Pixel 7"] },
      testIgnore: ["**/acabados.spec.ts", "**/*-escritorio.spec.ts"],
    },
  ],
  // Con BASE_URL se prueba un despliegue existente; si no, el build de producción local.
  webServer: externalBaseUrl
    ? undefined
    : {
        command: `npm run build && npm run start -- --port ${PORT} --hostname 127.0.0.1`,
        url: baseURL,
        reuseExistingServer: !isCI,
        timeout: 240_000,
        stdout: "ignore",
        stderr: "pipe",
      },
});

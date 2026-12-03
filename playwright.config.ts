import { defineConfig, devices } from "@playwright/test";

import { FULL_SIZE_PROJECT, FULL_SIZE_TAG } from "./tests/e2e/utils/resolution";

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

/**
 * Densidad de píxeles emulada en las pruebas a resolución reducida (ver el
 * comentario de `projects`). La de escritorio deja el lienzo en 640 × 360 y la
 * de móvil en 309 × 629.
 */
const REDUCED_DESKTOP_SCALE = 0.5;
const REDUCED_MOBILE_SCALE = 0.75;

/** Pruebas de escritorio a tamaño real (lienzo de 1280 × 720): las de la etiqueta. */
const FULL_SIZE_GREP = new RegExp(FULL_SIZE_TAG);

const PORT = 3100;
/** Despliegue de producción: el que prueba `npm run e2e:prod` si no se indica otro con `BASE_URL`. */
const PRODUCTION_URL = "https://mechashift.vercel.app";
const isProductionRun = process.env.npm_lifecycle_event === "e2e:prod";
const externalBaseUrl = process.env.BASE_URL || (isProductionRun ? PRODUCTION_URL : undefined);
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
  //
  // Resolución de prueba. SwiftShader rasteriza en la CPU y su coste crece con los
  // píxeles del lienzo. Las pruebas bajan la densidad de píxeles del navegador emulado
  // (`deviceScaleFactor`), no la ventana: la aplicación no cambia y no sabe que la
  // prueban. Ve un `window.devicePixelRatio` menor y renderiza su lienzo con esa
  // densidad (`renderPixelRatio`, `src/lib/scene/quality.ts`). La ventana en píxeles CSS
  // sigue siendo la del perfil, así que la maquetación, el encuadre (misma relación de
  // aspecto) y el nivel de calidad de los efectos (calculado con el tamaño CSS y el
  // puntero) son los mismos que a tamaño real:
  // - escritorio: ventana de 1280 × 720 con densidad 0,5 → lienzo de 640 × 360 (antes 1280 × 720);
  // - móvil (Pixel 7): ventana de 412 × 839 con densidad 0,75 → lienzo de 309 × 629
  //   (antes 618 × 1258, con la densidad de 2,625 limitada a 1,5 por la aplicación).
  //
  // Pruebas de escritorio a tamaño real (proyecto «escritorio-real», densidad 1, lienzo
  // de 1280 × 720). Llevan la etiqueta `@tamano-real` (`FULL_SIZE_TAG`) y en escritorio no se
  // ejecutan además a resolución reducida. `checkCanvasResolution` comprueba en cada una el
  // tamaño del lienzo.
  // Pruebas finas, que dependen de pocos píxeles:
  // 1. colores-escritorio.spec.ts › Low-poly plano: cada zona cambia data-colors… (coche: las cuatro zonas, Luces en vehículo)
  // 2. moto-colores-escritorio.spec.ts › moto · Low-poly plano: cada zona cambia data-colors… (moto)
  // 3. camion-caza-colores-escritorio.spec.ts › camión · Low-poly plano: cada zona cambia data-colors… (camión)
  // 4. camion-caza-colores-escritorio.spec.ts › caza · Low-poly plano: cada zona cambia data-colors… (caza)
  // 5. acabados.spec.ts › Cel-shading de cómic: vehículo y robot se ven distintos, la animación es real y
  //    el lienzo se redibuja limpio (contorno del cómic con `autoClear`)
  // 6. camion-caza-escritorio.spec.ts › camión: con la cámara épica final, el robot cabe por arriba en escritorio
  // 7. camion-caza-escritorio.spec.ts › caza: con la cámara épica final, el robot cabe por arriba en escritorio
  // Y una por un efecto de la densidad emulada, no de los píxeles:
  // 8. hangar.spec.ts › guardar, recargar y persistir, cargar, contar la transformación y borrar (solo con
  //    sesión, en local: en el CI se omite). Con la densidad 0,5, axe en el hangar deja ocupado el proceso
  //    de la GPU de SwiftShader y el clic en «Cargar» se para 4–6 s (0,3–1,4 s con densidad 1), más que
  //    los 5 s del aviso «cargado en el taller» que comprueba.
  // `npx playwright test --list --project=escritorio-real` debe dar exactamente estas ocho (la 8,
  // omitida si faltan las variables del hangar con sesión, como en el CI).
  // El proyecto «movil» no tiene pruebas a tamaño real: las finas son de archivos de escritorio, y la 8
  // pasa en móvil con su densidad reducida.
  projects: [
    {
      name: "escritorio",
      use: { ...devices["Desktop Chrome"], deviceScaleFactor: REDUCED_DESKTOP_SCALE },
      testIgnore: "**/*-movil.spec.ts",
      grepInvert: FULL_SIZE_GREP,
    },
    {
      name: FULL_SIZE_PROJECT,
      use: { ...devices["Desktop Chrome"] },
      testIgnore: "**/*-movil.spec.ts",
      grep: FULL_SIZE_GREP,
    },
    {
      name: "movil",
      // Perfil de teléfono con Chromium (viewport, táctil y agente móvil), con la densidad reducida.
      use: { ...devices["Pixel 7"], deviceScaleFactor: REDUCED_MOBILE_SCALE },
      testIgnore: ["**/acabados.spec.ts", "**/*-escritorio.spec.ts"],
    },
  ],
  // Con BASE_URL se prueba un despliegue existente; si no, el build de producción local
  // (salvo `npm run e2e:prod`, que sin BASE_URL prueba el despliegue de producción).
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

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { measureFlicker, type FlickerReport } from "./utils/flicker";
import type { RgbaImage } from "./utils/pixels";
import { decodePng } from "./utils/png";
import { openScene } from "./utils/transform";

/**
 * Neón sin mareo (CA2 de la tarea 06b): variación de luminancia de la pantalla
 * durante la transformación con el acabado neón, con el criterio de destello
 * general de WCAG 2.3.1 (ver `utils/flicker.ts`).
 *
 * La pantalla se muestrea a 30 capturas por segundo de tiempo de la página, no
 * del reloj de la máquina: el reloj de la página (`page.clock`) se detiene y se
 * avanza 1/30 s antes de cada captura. Con SwiftShader cada fotograma tarda
 * mucho más que eso en dibujarse, pero la aplicación ve el tiempo que le da la
 * prueba: la transformación, la cámara épica, el entorno animado, la estela, el
 * destello y la sacudida avanzan como en un dispositivo que dibujara 60
 * fotogramas por segundo. Sin diagnóstico: con el giro automático y el reloj
 * del entorno en marcha, como los ve el usuario. Las capturas son de la página
 * entera (lienzo, capas CSS del acabado, destello e interfaz).
 *
 * Con `NEON_FRAMES_DIR` definida, guarda las capturas en esa carpeta (para
 * revisarlas a ojo; fuera del repositorio).
 */
const SAMPLE_FPS = 30;
/** Tiempo que se sigue midiendo tras encajar: el destello dura 0,9 s y la sacudida, menos. */
const AFTER_LOCK_SECONDS = 1.2;
/** Duración de la ida (ritmo épico) en segundos; se duplica aquí a propósito. */
const EPIC_DURATION_SECONDS = 3.6;
/** Reposo previo con el reloj detenido, para empezar con el entorno en marcha. */
const LEAD_IN_MS = 300;
/**
 * Cambios grandes de luminancia de la pantalla completa por segundo: la tarea
 * los quiere por debajo de 3. Con la referencia eran 2 (escritorio y móvil);
 * con la corrección, 0.
 */
const MAX_LARGE_CHANGES_PER_SECOND = 2;
/**
 * Cambios grandes por segundo en la peor de las nueve zonas (cada una del orden
 * del área mínima de WCAG). WCAG 2.3.1 admite 3 destellos (6 cambios); con la
 * referencia eran 4 y con la corrección 2–3: lo que queda son las aristas del
 * robot que cruzan el centro con la cámara épica (movimiento, no parpadeo).
 */
const MAX_ZONE_CHANGES_PER_SECOND = 3;
/**
 * Mayor salto de la luminancia media de una zona entre dos capturas seguidas.
 * Con la referencia, 0,26–0,37 (los brillos del suelo barriendo la pantalla con
 * la estela y el destello blanco); con la corrección, 0,10–0,17.
 */
const MAX_ZONE_STEP = 0.2;
const NEON_TEST_TIMEOUT = 600_000;

async function captureSequence(page: Page, frames: number): Promise<RgbaImage[]> {
  const images: RgbaImage[] = [];
  for (let i = 0; i < frames; i += 1) {
    await page.clock.runFor(1000 / SAMPLE_FPS);
    images.push(decodePng(await page.screenshot({ animations: "allow", caret: "initial" })));
  }
  return images;
}

function saveFrames(images: readonly RgbaImage[], shots: readonly Buffer[], testInfo: TestInfo, label: string): void {
  const dir = process.env.NEON_FRAMES_DIR;
  if (!dir || images.length === 0) return;
  const target = join(dir, `${testInfo.project.name}-${label}`);
  mkdirSync(target, { recursive: true });
  shots.forEach((png, i) => writeFileSync(join(target, `${String(i).padStart(3, "0")}.png`), png));
}

function annotate(testInfo: TestInfo, label: string, report: FlickerReport): void {
  const f = (v: number) => v.toFixed(4);
  testInfo.annotations.push({
    type: `${label}: cambios grandes/s (pantalla · peor zona) · área con >3/s · variación media/s · mayor salto (pantalla · zona) · cambio medio por píxel`,
    description: `${report.fullScreenPerSecond} · ${report.zonePerSecond} · ${f(report.flickerArea)} · ${f(report.meanVariationPerSecond)} · ${f(report.maxFrameStep)} · ${f(report.maxZoneStep)} · ${f(report.meanPixelChange)}`,
  });
  testInfo.annotations.push({
    type: `${label}: luminancia media por captura (${report.frames} a ${report.fps}/s)`,
    description: report.series.map((v) => v.toFixed(3)).join(" "),
  });
}

async function measureTransformation(page: Page, testInfo: TestInfo, label: string): Promise<FlickerReport> {
  // El reloj falso se instala antes de cargar (la aplicación guarda sus funciones de tiempo al
  // arrancar) y corre solo hasta que la escena está lista; después se detiene y lo avanza la prueba.
  await page.clock.install();
  // Sin esperar a fotogramas estables: con el reloj detenido el ritmo de la máquina no importa.
  const scene = await openScene(page, "/?finish=neon", { stableFrames: false });
  await expect(scene).toHaveAttribute("data-finish", "neon");
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + LEAD_IN_MS);
  // Con el reloj detenido, `click` esperaría fotogramas que no llegan: se envía el clic directamente.
  await page.getByRole("button", { name: "Transformar" }).dispatchEvent("click");
  const frames = Math.ceil((EPIC_DURATION_SECONDS + AFTER_LOCK_SECONDS) * SAMPLE_FPS);
  const shots: Buffer[] = [];
  const images: RgbaImage[] = [];
  for (let i = 0; i < frames; i += 1) {
    await page.clock.runFor(1000 / SAMPLE_FPS);
    const png = await page.screenshot({ animations: "allow", caret: "initial" });
    shots.push(png);
    images.push(decodePng(png));
  }
  await expect(scene).toHaveAttribute("data-transform-state", "robot");
  saveFrames(images, shots, testInfo, label);
  const report = measureFlicker(images, SAMPLE_FPS);
  annotate(testInfo, label, report);
  return report;
}

test.describe("neón sin mareo", () => {
  test.describe.configure({ timeout: NEON_TEST_TIMEOUT });

  test("transformación con el neón: menos de 3 cambios grandes de luminancia por segundo en la pantalla, como mucho 3 por zona y sin saltos grandes", async ({
    page,
  }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const report = await measureTransformation(page, testInfo, "ida");
    expect(report.fullScreenPerSecond, "pantalla completa").toBeLessThanOrEqual(MAX_LARGE_CHANGES_PER_SECOND);
    expect(report.zonePerSecond, "peor zona").toBeLessThanOrEqual(MAX_ZONE_CHANGES_PER_SECOND);
    expect(report.maxZoneStep, "mayor salto de una zona").toBeLessThanOrEqual(MAX_ZONE_STEP);
    expect(errors).toEqual([]);
  });

  test.describe("con movimiento reducido", () => {
    test.use({ reducedMotion: "reduce" });

    test("el neón no parpadea: sin cambios grandes y con el entorno quieto en reposo", async ({ page }, testInfo) => {
      const errors = collectBrowserErrors(page);
      const report = await measureTransformation(page, testInfo, "movimiento-reducido");
      expect(report.fullScreenPerSecond, "pantalla completa").toBeLessThanOrEqual(MAX_LARGE_CHANGES_PER_SECOND);
      expect(report.zonePerSecond, "peor zona").toBeLessThanOrEqual(MAX_ZONE_CHANGES_PER_SECOND);
      // En reposo como robot, el entorno del neón (rejilla, anillo) no se mueve ni pulsa: un
      // segundo de capturas sin ningún cambio grande ni parpadeo fino.
      const rest = await captureSequence(page, SAMPLE_FPS);
      const still = measureFlicker(rest, SAMPLE_FPS);
      annotate(testInfo, "movimiento reducido · reposo", still);
      expect(still.zonePerSecond).toBe(0);
      expect(still.flickerArea).toBe(0);
      expect(errors).toEqual([]);
    });
  });
});

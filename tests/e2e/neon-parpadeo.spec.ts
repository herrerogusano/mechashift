import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { measureFlicker, type FlickerReport } from "./utils/flicker";
import type { RgbaImage } from "./utils/pixels";
import { decodePng } from "./utils/png";

/**
 * Neón sin mareo (CA2 de la tarea 06b): variación de luminancia de la pantalla
 * durante la transformación con el acabado neón, con el criterio de destello
 * general de WCAG 2.3.1 (ver `utils/flicker.ts`).
 *
 * La pantalla se captura en cada fotograma dibujado, con el tiempo de la página, no
 * del reloj de la máquina: el reloj de la página (`page.clock`) se detiene y se
 * avanza un fotograma (16 ms) antes de cada captura. Con SwiftShader cada fotograma tarda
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
/**
 * Una captura por fotograma dibujado: el reloj falso de Playwright dispara
 * `requestAnimationFrame` cada 16 ms, así que se avanza exactamente eso (62,5
 * fotogramas por segundo). Con 30 capturas por segundo se saltaba uno de cada
 * dos fotogramas y un destello de un solo fotograma no se veía (revisión 06b-r1).
 */
const FRAME_MS = 16;
const SAMPLE_FPS = 1000 / FRAME_MS;
/** Tiempo que se sigue midiendo tras encajar: el destello dura 0,9 s y la sacudida, menos. */
const AFTER_LOCK_SECONDS = 1.2;
/** Duración de la ida (ritmo épico) en segundos; se duplica aquí a propósito. */
const EPIC_DURATION_SECONDS = 3.6;
/**
 * Fotograma, contado desde que carga la página, en el que empieza la ida. Fijo
 * (no «tanto después de estar lista»): el estado de partida (ángulo del giro
 * automático, rejilla, pulso del anillo) depende de los fotogramas dibujados
 * desde la carga, y el número de fotogramas hasta estar lista varía de una
 * ejecución a otra. Con `NEON_START_FRAME` se mide desde otro punto de partida
 * (el giro automático mueve la cámara unos 0,06 rad por segundo).
 */
const START_FRAME = 150;
function startFrame(): number {
  const value = Number(process.env.NEON_START_FRAME);
  return Number.isInteger(value) && value > 0 ? value : START_FRAME;
}
/** Hora fija del reloj de la página al cargar. */
const CLOCK_START = Date.UTC(2026, 0, 1);
/** Adelanto con el que se detiene el reloj tras instalarlo (antes de cargar la página). */
const PAUSE_MARGIN_MS = 10_000;
/** Fotogramas como mucho hasta que la escena está lista. */
const MAX_LOAD_FRAMES = 3000;
/**
 * Cambios grandes de luminancia de la pantalla completa por segundo: la tarea
 * los quiere por debajo de 3. Con la referencia, 2 (escritorio y móvil); con la
 * corrección, 0. Medido en cada fotograma.
 */
const MAX_LARGE_CHANGES_PER_SECOND = 2;
/**
 * Cambios grandes por segundo en la peor de las nueve zonas (cada una del orden
 * del área mínima de WCAG). WCAG 2.3.1 admite 3 destellos (6 cambios). Con la
 * referencia, 4 en escritorio y móvil (y de 4 a 6 en móvil según el ángulo de
 * partida de la cámara); con la corrección, 2 en escritorio y 2 o 3 en móvil
 * según el ángulo de partida (3 en el CI). El límite falla con la referencia,
 * pero en móvil no deja margen.
 */
const MAX_ZONE_CHANGES_PER_SECOND = 3;
/**
 * Mayor salto de la luminancia media de una zona entre dos fotogramas seguidos.
 * Con la referencia, 0,36 (escritorio) y 0,35 (móvil): brillos del suelo y de la
 * chapa de un solo fotograma, la estela y el destello blanco. Con la corrección,
 * 0,05 y 0,06 (0,08 como mucho en los demás ángulos de partida medidos en móvil).
 */
const MAX_ZONE_STEP = 0.15;
const NEON_TEST_TIMEOUT = 600_000;

/**
 * Avanza un fotograma y espera a que la GPU termine de dibujarlo (`gl.finish()`
 * sobre el contexto del lienzo): sin esa espera, la captura a veces mostraba
 * aún el fotograma anterior y la secuencia variaba de una ejecución a otra.
 */
async function step(page: Page): Promise<void> {
  await page.clock.runFor(FRAME_MS);
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    const gl = canvas?.getContext("webgl2");
    gl?.finish();
  });
}

async function captureSequence(page: Page, frames: number): Promise<RgbaImage[]> {
  const images: RgbaImage[] = [];
  for (let i = 0; i < frames; i += 1) {
    await step(page);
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
  // El reloj falso se instala detenido antes de cargar (la aplicación guarda sus funciones de
  // tiempo al arrancar) y solo avanza cuando lo avanza la prueba, fotograma a fotograma, también
  // mientras carga. Así el giro automático deja la cámara siempre en el mismo sitio al empezar la
  // ida: con el reloj en marcha durante la carga, el ángulo de partida (y con él la trayectoria
  // de la cámara épica) dependía de lo que tardara la máquina en cargar, y la medida variaba.
  await page.clock.install({ time: CLOCK_START });
  // Con margen: entre `install` y `pauseAt` el reloj corre, y pausar en el pasado falla.
  await page.clock.pauseAt(CLOCK_START + PAUSE_MARGIN_MS);
  await page.goto("/?finish=neon");
  const scene = page.getByTestId("scene");
  let loadFrames = 0;
  while ((await scene.getAttribute("data-finish-ready")) !== "true") {
    if (loadFrames >= MAX_LOAD_FRAMES) throw new Error(`La escena no estuvo lista en ${MAX_LOAD_FRAMES} fotogramas`);
    await page.clock.runFor(FRAME_MS);
    loadFrames += 1;
  }
  await expect(scene).toHaveAttribute("data-finish", "neon");
  testInfo.annotations.push({ type: `${label}: fotogramas hasta la escena lista`, description: String(loadFrames) });
  const start = startFrame();
  if (loadFrames > start) throw new Error(`La escena tardó ${loadFrames} fotogramas en estar lista, más que el de partida (${start})`);
  for (let frame = loadFrames; frame < start; frame += 1) await page.clock.runFor(FRAME_MS);
  // Con el reloj detenido, `click` esperaría fotogramas que no llegan: se envía el clic directamente.
  await page.getByRole("button", { name: "Transformar" }).dispatchEvent("click");
  const frames = Math.ceil((EPIC_DURATION_SECONDS + AFTER_LOCK_SECONDS) * SAMPLE_FPS);
  const shots: Buffer[] = [];
  const images: RgbaImage[] = [];
  for (let i = 0; i < frames; i += 1) {
    await step(page);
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

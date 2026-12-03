import { expect, test, type Locator, type Page } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { armAnimationCaptures, readAnimationCaptures, waitForAnimationFrames } from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import {
  expectFinishChecked,
  finishGroup,
  finishRadio,
  FINISHES,
  nextFinish,
  readGpuMemory,
  type FinishId,
} from "./utils/finishes";
import { diffRatio, nonUniformRatio, type RgbaImage } from "./utils/pixels";
import { checkCanvasResolution, sizeDetails } from "./utils/resolution";
import {
  annotateCycle,
  captureWhenSettled,
  openScene,
  readStateTransitions,
  recordStateTransitions,
  SLOW_SETTLE_TIMEOUT,
  statesOnly,
  STATE_TIMEOUT,
  waitForFinish,
} from "./utils/transform";

/**
 * Pruebas de los siete acabados (proyecto «escritorio»).
 *
 * Los acabados con postproceso o materiales físicos dibujan pocos fotogramas
 * por segundo con WebGL por software (medido en Windows: 4–16 fps a 1280 × 720),
 * así que estas pruebas tienen un tiempo máximo propio. No esperan a un bucle
 * sin parones al abrir: las capturas quietas esperan a que la imagen deje de
 * cambiar, y la duración de la ida se acota con el mayor hueco medido.
 */
const FINISH_TEST_TIMEOUT = 240_000;
/** Duración nominal de vehículo a robot (ritmo épico), en ms. */
const FORWARD_DURATION_MS = 3_600;
/** Margen para la entrega del clic y el registro del cambio de estado, en ms. */
const INPUT_SLACK_MS = 1_000;
/** Proporción mínima de píxeles distintos del primero: el lienzo tiene contenido. */
const MIN_NON_UNIFORM_RATIO = 0.05;
/** Proporción mínima de píxeles que cambian entre vehículo y robot. */
const MIN_STATE_DIFF_RATIO = 0.05;
/** Proporción mínima de cambio entre dos capturas durante la animación. */
const MIN_ANIMATION_DIFF_RATIO = 0.01;
/** Fotogramas entre las dos capturas tomadas durante la transformación. */
const FRAMES_BETWEEN_ANIMATION_CAPTURES = 2;
/**
 * Separación mínima en tiempo real entre esas dos capturas (un 14 % de la ida),
 * para que el cambio no dependa de cuántos fotogramas suelte el navegador.
 */
const MIN_ANIMATION_CAPTURE_SEPARATION_MS = 500;
/** Fotogramas que se dejan pasar tras fijar el deslizador antes de capturar. */
const FRAMES_AFTER_SEEK = 3;
/**
 * Proporción máxima de cambio entre dos capturas de la misma pose con la misma
 * cámara, una de ellas tras pasar por otra pose. Si el lienzo no se borra entre
 * fotogramas (contorno del cómic sin `autoClear`), la segunda arrastra restos de
 * la pose intermedia y la supera.
 */
const MAX_REDRAW_DIFF_RATIO = 0.01;
/** Proporción mínima de píxeles que cambian al cambiar de acabado con el coche en reposo. */
const MIN_FINISH_DIFF_RATIO = 0.2;
/** Vueltas completas a los siete acabados en la prueba de fugas de memoria. */
const MEMORY_CYCLES = 2;

const PROGRESS_SLIDER = { name: "Progreso de la transformación" } as const;

function annotate(type: string, value: number): void {
  test.info().annotations.push({ type, description: value.toFixed(4) });
}

function open(page: Page, path: string): Promise<Locator> {
  return openScene(page, path, { stableFrames: false });
}

async function seek(page: Page, scene: Locator, progress: "0" | "1"): Promise<RgbaImage> {
  await page.getByRole("slider", PROGRESS_SLIDER).fill(progress);
  await expect(scene).toHaveAttribute("data-transform-state", progress === "1" ? "robot" : "vehicle");
  await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
  return settled(page, scene);
}

/** Captura con la imagen quieta, con margen para los acabados pesados. */
function settled(page: Page, scene: Locator): Promise<RgbaImage> {
  return captureWhenSettled(page, scene, SLOW_SETTLE_TIMEOUT);
}

async function fullCycle(page: Page, scene: Locator): Promise<void> {
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle");
  await recordStateTransitions(scene);
  await page.getByRole("button", { name: "Transformar" }).click();
  await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
  await page.getByRole("button", { name: "Volver" }).click();
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
  expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);

  // Tiempo real: la ida dura 3,6 s aunque haya pocos fotogramas. El estado cambia en el
  // primer fotograma después de los 3,6 s, así que se retrasa como mucho un hueco entre
  // fotogramas (más la entrega del clic). Una ida estirada por fotogramas lentos no cabe.
  const { forwardMs, backMs, frames } = await annotateCycle(page, test.info());
  expect(forwardMs).toBeGreaterThanOrEqual(FORWARD_DURATION_MS);
  expect(forwardMs).toBeLessThanOrEqual(FORWARD_DURATION_MS + frames.maxGapMs + INPUT_SLACK_MS);
  expect(backMs).toBeLessThan(forwardMs);
}

test.describe("acabados", () => {
  test.describe.configure({ timeout: FINISH_TEST_TIMEOUT });

  for (const finish of FINISHES) {
    test(`${finish.name}: con ?finish=${finish.id} transforma y vuelve sin errores`, async ({ page }) => {
      const errors = collectBrowserErrors(page);
      const scene = await open(page, `/?finish=${finish.id}`);
      await expect(scene).toHaveAttribute("data-finish", finish.id);
      await expectFinishChecked(page, finish.id);
      await fullCycle(page, scene);
      expect(errors).toEqual([]);
    });

    test(`${finish.name}: vehículo y robot se ven distintos, la animación es real y el lienzo se redibuja limpio`, sizeDetails(finish.id === "comic"), async ({
      page,
    }, testInfo) => {
      const errors = collectBrowserErrors(page);
      const scene = await open(page, `/?finish=${finish.id}&debug=1`);
      await checkCanvasResolution(page, scene, testInfo);

      const vehicle = await settled(page, scene);
      annotate("vehículo: nonUniformRatio", nonUniformRatio(vehicle));
      expect(nonUniformRatio(vehicle)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);

      // Las dos capturas se toman dentro de la página, en cuanto empieza la ida, para que
      // caigan en sus 3,6 s reales aunque el acabado dibuje pocos fotogramas por segundo.
      await armAnimationCaptures(scene, FRAMES_BETWEEN_ANIMATION_CAPTURES, MIN_ANIMATION_CAPTURE_SEPARATION_MS);
      await page.getByRole("button", { name: "Transformar" }).click();
      const during = await readAnimationCaptures(page, STATE_TIMEOUT);
      test.info().annotations.push({
        type: "capturas durante la ida (inicio y fin de cada una, ms desde el comienzo)",
        description: during.timesMs.map((t) => t.toFixed(0)).join(" / "),
      });
      test.info().annotations.push({
        type: "fotogramas de la ida · mayor hueco (ms) · segunda captura separada",
        description: `${during.frames} · ${during.maxGapMs.toFixed(0)} · ${during.separated ? "sí" : "no"}`,
      });
      // Con un solo fotograma en la ida no hay dos capturas que comparar: falla con un mensaje claro.
      expect(
        during.frames,
        `la ida solo dibujó ${during.frames} fotograma(s) (mayor hueco ${during.maxGapMs.toFixed(0)} ms): hacen falta 2 para comprobar que hay animación`,
      ).toBeGreaterThanOrEqual(2);
      expect(during.states).toEqual(["transforming", "transforming"]);
      annotate("durante la transformación: diffRatio", diffRatio(during.first, during.second));
      expect(diffRatio(during.first, during.second)).toBeGreaterThan(MIN_ANIMATION_DIFF_RATIO);

      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      const robot = await settled(page, scene);
      annotate("robot: nonUniformRatio", nonUniformRatio(robot));
      annotate("vehículo frente a robot: diffRatio", diffRatio(vehicle, robot));
      expect(nonUniformRatio(robot)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
      expect(diffRatio(vehicle, robot)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);

      // Misma cámara (encuadre fijo del diagnóstico): robot, vehículo y otra vez robot. Tras la ida
      // el deslizador ya está en 1 y rellenarlo con 1 no lo mueve: primero se lleva a 0 para que
      // todas las capturas siguientes usen el encuadre fijo, no la cámara final de la ida.
      await seek(page, scene, "0");
      const robotFirst = await seek(page, scene, "1");
      const vehicleSameCamera = await seek(page, scene, "0");
      const robotAgain = await seek(page, scene, "1");
      annotate("misma cámara, vehículo frente a robot: diffRatio", diffRatio(vehicleSameCamera, robotFirst));
      annotate("robot redibujado tras pasar por vehículo: diffRatio", diffRatio(robotFirst, robotAgain));
      expect(diffRatio(vehicleSameCamera, robotFirst)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
      expect(diffRatio(robotFirst, robotAgain)).toBeLessThan(MAX_REDRAW_DIFF_RATIO);
      expect(errors).toEqual([]);
    });
  }

  test("dos acabados distintos se ven distintos con el coche en reposo (cada cambio con la tecla A)", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await open(page, "/?debug=1");
    let current: FinishId = "low-poly-plano";
    let previous = await settled(page, scene);
    for (let i = 0; i < FINISHES.length - 1; i += 1) {
      const next = nextFinish(current);
      await page.keyboard.press("a");
      await waitForFinish(scene, next);
      const capture = await settled(page, scene);
      const change = diffRatio(previous, capture);
      annotate(`${current} frente a ${next}: diffRatio`, change);
      expect(change, `${current} → ${next}`).toBeGreaterThan(MIN_FINISH_DIFF_RATIO);
      previous = capture;
      current = next;
    }
    expect(errors).toEqual([]);
  });

  test("el selector y la tecla A cambian el acabado en vivo como vehículo y como robot", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await open(page, "/");
    await expectFinishChecked(page, "low-poly-plano");
    await expect(finishGroup(page)).toHaveAccessibleName("Acabado");

    // Vehículo: opción del grupo y tecla A.
    await finishRadio(page, "metalico-pulido").click();
    await waitForFinish(scene, "metalico-pulido");
    await page.keyboard.press("a");
    await waitForFinish(scene, "comic");
    await expectFinishChecked(page, "comic");

    // Mientras se transforma, el acabado no cambia: las opciones se desactivan y la tecla A no hace nada.
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "transforming");
    await expect(finishRadio(page, "neon")).toHaveAttribute("aria-disabled", "true");
    // Playwright no hace clic en un control `aria-disabled`: se despacha el clic directamente.
    await finishRadio(page, "neon").dispatchEvent("click");
    await page.keyboard.press("a");
    await expect(scene).toHaveAttribute("data-finish", "comic");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(scene).toHaveAttribute("data-finish", "comic");
    await expect(finishRadio(page, "neon")).not.toHaveAttribute("aria-disabled", "true");

    // Robot: opción del grupo y tecla A.
    await finishRadio(page, "neon").click();
    await waitForFinish(scene, "neon");
    await expect(scene).toHaveAttribute("data-transform-state", "robot");
    await page.keyboard.press("A");
    await waitForFinish(scene, "juguete");
    await expect(scene).toHaveAttribute("data-transform-state", "robot");

    // La transformación sigue funcionando con el acabado nuevo.
    await recordStateTransitions(scene);
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    expect(statesOnly(await readStateTransitions(page))).toEqual(["reverting", "vehicle", "transforming", "robot"]);
    await expect(scene).toHaveAttribute("data-finish", "juguete");
    expect(errors).toEqual([]);
  });

  test("axe sin violaciones serias ni críticas con cada uno de los siete acabados", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await open(page, "/");
    await expect(finishGroup(page)).toHaveAccessibleName("Acabado");
    for (const finish of FINISHES) {
      await finishRadio(page, finish.id).click();
      await waitForFinish(scene, finish.id);
      await expectFinishChecked(page, finish.id);
      expect(await blockingViolations(page), finish.id).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test("con calidad baja el contorno del cómic se reduce: menos llamadas y triángulos por fotograma", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const cost: Record<"high" | "low", { calls: number; triangles: number }> = {
      high: { calls: 0, triangles: 0 },
      low: { calls: 0, triangles: 0 },
    };
    for (const quality of ["high", "low"] as const) {
      const scene = await open(page, `/?finish=comic&debug=1&quality=${quality}`);
      await expect(scene).toHaveAttribute("data-quality", quality);
      await settled(page, scene);
      const { calls, triangles } = await readGpuMemory(page);
      cost[quality] = { calls, triangles };
      test.info().annotations.push({ type: `cómic, calidad ${quality}`, description: `${calls} llamadas, ${triangles} triángulos` });
    }
    // El contorno sigue (la pasada existe), pero sin las mallas de detalle.
    expect(cost.low.calls).toBeLessThan(cost.high.calls);
    expect(cost.low.triangles).toBeLessThan(cost.high.triangles);
    expect(errors).toEqual([]);
  });

  test("un id de acabado desconocido cae en el acabado por defecto sin errores", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await open(page, "/?finish=no-existe");
    await expect(scene).toHaveAttribute("data-finish", "low-poly-plano");
    await expectFinishChecked(page, "low-poly-plano");
    expect(errors).toEqual([]);
  });

  test("cambiar de acabado libera los recursos de GPU del anterior", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await open(page, "/?debug=1");
    const baseline = await readGpuMemory(page);
    test.info().annotations.push({ type: "memoria inicial (low-poly)", description: JSON.stringify(baseline) });
    let current: FinishId = "low-poly-plano";
    let firstLapPrograms: number | null = null;
    for (let lap = 1; lap <= MEMORY_CYCLES; lap += 1) {
      for (let i = 0; i < FINISHES.length; i += 1) {
        current = nextFinish(current);
        await page.keyboard.press("a");
        await waitForFinish(scene, current);
      }
      expect(current).toBe("low-poly-plano");
      const after = await readGpuMemory(page);
      test.info().annotations.push({ type: `memoria tras la vuelta ${lap}`, description: JSON.stringify(after) });
      // Geometrías y texturas vuelven exactamente a las del principio.
      expect(after.geometries).toBe(baseline.geometries);
      expect(after.textures).toBe(baseline.textures);
      // three.js conserva en caché algunos programas internos (sombras, pasadas) tras la primera
      // vuelta; lo que no puede pasar es que sigan creciendo en las siguientes.
      firstLapPrograms ??= after.programs;
      expect(after.programs).toBe(firstLapPrograms);
    }
    expect(errors).toEqual([]);
  });
});

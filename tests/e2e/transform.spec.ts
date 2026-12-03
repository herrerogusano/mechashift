import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  armAnimationCaptures,
  captureCanvas,
  readAnimationCaptures,
  readWebGLInfo,
  waitForAnimationFrames,
} from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import { diffRatio, nonUniformRatio } from "./utils/pixels";
import { productionDetails } from "./utils/production";
import { checkCanvasResolution } from "./utils/resolution";
import {
  annotateCycle,
  captureWhenSettled,
  durationFromInput,
  maxFrameGap,
  openScene,
  readStateTransitions,
  recordStateTransitions,
  statesOnly,
  STATE_TIMEOUT,
} from "./utils/transform";

/** Duración nominal de vehículo a robot (ritmo épico), en ms. */
const FORWARD_DURATION_MS = 3_600;
/**
 * Margen superior de la ida. La línea de tiempo va en tiempo real (sin el
 * suavizado de retrasos de GSAP): un fotograma lento no la alarga, solo
 * retrasa hasta el siguiente fotograma el cambio de estado.
 */
const FORWARD_DURATION_MAX_MS = 6_000;
/**
 * Mayor hueco admitido entre dos fotogramas durante el ciclo con low-poly. Con
 * la línea de tiempo en tiempo real, un parón ya no alarga la ida (la animación
 * salta), así que es esta comprobación la que detecta un bloqueo de la escena
 * durante la transformación. Medido: 267–317 ms en el CI y 283–367 ms en Linux.
 */
const MAX_ANIMATION_FRAME_GAP_MS = 1_000;
/** Con movimiento reducido, la transformación (fundido) llega a robot antes de este tiempo. */
const REDUCED_MOTION_MAX_MS = 1_500;
/** Proporción mínima de píxeles distintos del primero: el lienzo tiene contenido. */
const MIN_NON_UNIFORM_RATIO = 0.05;
/**
 * Proporción mínima de píxeles que cambian entre vehículo y robot. Se aplica
 * también con la misma cámara, de modo que solo las poses pueden superarla.
 */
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

const PROGRESS_SLIDER = { name: "Progreso de la transformación" } as const;

async function expectFullCycle(page: Page, scene: Locator, trigger: () => Promise<void>): Promise<void> {
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle");
  await recordStateTransitions(scene);

  await trigger();
  await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
  await expect(page.getByRole("button", { name: "Volver" })).toBeVisible();

  await trigger();
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
  await expect(page.getByRole("button", { name: "Transformar" })).toBeVisible();

  const states = statesOnly(await readStateTransitions(page));
  expect(states).toEqual(["transforming", "robot", "reverting", "vehicle"]);
}

test.describe("transformación del coche", () => {
  test("renderiza la escena con WebGL 2 por software y contenido en el lienzo", productionDetails(), async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1");
    await checkCanvasResolution(page, scene, testInfo);

    const info = await readWebGLInfo(scene);
    expect(info?.isWebGL2).toBe(true);
    expect(info?.contextLost).toBe(false);
    expect(info?.renderer).toMatch(/SwiftShader/i);
    testInfo.annotations.push({ type: "renderer", description: info?.renderer ?? "" });

    const ratio = nonUniformRatio(await captureCanvas(scene));
    testInfo.annotations.push({ type: "nonUniformRatio", description: ratio.toFixed(4) });
    expect(ratio).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
    expect(errors).toEqual([]);
  });

  test("el botón transforma y vuelve, con la duración del ritmo épico", productionDetails(), async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page);

    await expectFullCycle(page, scene, async () => {
      const button = page.getByRole("button", { name: /^(Transformar|Volver)$/ });
      await button.click();
    });

    const { forwardMs, backMs, frames } = await annotateCycle(page, testInfo);
    expect(forwardMs).toBeGreaterThanOrEqual(FORWARD_DURATION_MS);
    expect(forwardMs).toBeLessThanOrEqual(FORWARD_DURATION_MAX_MS);
    expect(backMs).toBeLessThan(forwardMs);
    expect(frames.maxGapMs).toBeLessThan(MAX_ANIMATION_FRAME_GAP_MS);
    expect(errors).toEqual([]);
  });

  test("la barra espaciadora transforma y vuelve", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page);
    await expectFullCycle(page, scene, () => page.keyboard.press("Space"));
    await annotateCycle(page, testInfo);
    expect(errors).toEqual([]);
  });

  test("vehículo y robot se ven distintos y la animación es real", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1");
    const note = (type: string, value: number) => testInfo.annotations.push({ type, description: value.toFixed(4) });

    const vehicle = await captureWhenSettled(page, scene);
    note("vehículo: nonUniformRatio", nonUniformRatio(vehicle));
    expect(nonUniformRatio(vehicle)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);

    // Las dos capturas se preparan dentro de la página (`createImageBitmap`, sin bloquear el
    // hilo principal) y se toman en cuanto empieza la ida: leer el lienzo de forma síncrona
    // desde Node podía tardar más que lo que quedaba de la ida (3,6 s en tiempo real).
    await armAnimationCaptures(scene, FRAMES_BETWEEN_ANIMATION_CAPTURES, MIN_ANIMATION_CAPTURE_SEPARATION_MS);
    await page.getByRole("button", { name: "Transformar" }).click();
    const during = await readAnimationCaptures(page, STATE_TIMEOUT);
    testInfo.annotations.push({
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
    note("durante la transformación: diffRatio", diffRatio(during.first, during.second));
    expect(diffRatio(during.first, during.second)).toBeGreaterThan(MIN_ANIMATION_DIFF_RATIO);

    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    const robot = await captureWhenSettled(page, scene);
    note("robot: nonUniformRatio", nonUniformRatio(robot));
    note("vehículo frente a robot: diffRatio", diffRatio(vehicle, robot));
    expect(nonUniformRatio(robot)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
    expect(diffRatio(vehicle, robot)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);

    // Misma cámara (la del final de la transformación), solo cambian las poses.
    await page.getByRole("slider", PROGRESS_SLIDER).fill("0");
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle");
    await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
    const vehicleSameCamera = await captureCanvas(scene);
    note("misma cámara, vehículo frente a robot: diffRatio", diffRatio(vehicleSameCamera, robot));
    expect(diffRatio(vehicleSameCamera, robot)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
    expect(errors).toEqual([]);
  });

  test("con ?debug=1 el deslizador fija las poses de vehículo y robot", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1");
    const slider = page.getByRole("slider", PROGRESS_SLIDER);
    await expect(slider).toBeVisible();

    await slider.fill("1");
    await expect(scene).toHaveAttribute("data-transform-state", "robot");
    await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
    const robot = await captureCanvas(scene);

    await slider.fill("0");
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle");
    await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
    const vehicle = await captureCanvas(scene);

    const change = diffRatio(vehicle, robot);
    testInfo.annotations.push({ type: "deslizador 0 frente a 1: diffRatio", description: change.toFixed(4) });
    expect(change).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
    expect(errors).toEqual([]);
  });

  test("sin ?debug=1 no hay deslizador de diagnóstico", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await openScene(page);
    await expect(page.getByRole("button", { name: "Transformar" })).toBeVisible();
    await expect(page.getByRole("slider")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test.describe("con movimiento reducido", () => {
    test.use({ reducedMotion: "reduce" });

    test("usa un fundido corto, sin destello, y vuelve", async ({ page }, testInfo) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page);
      await recordStateTransitions(scene);

      await page.getByRole("button", { name: "Transformar" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      await expect(page.getByTestId("flash")).toHaveCSS("opacity", "0");

      await page.getByRole("button", { name: "Volver" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });

      const transitions = await readStateTransitions(page);
      const forward = durationFromInput(transitions, "robot", 0);
      testInfo.annotations.push({ type: "ida con movimiento reducido (ms)", description: forward.toFixed(0) });
      testInfo.annotations.push({ type: "mayor hueco entre fotogramas", description: await maxFrameGap(page) });
      expect(forward).toBeLessThan(REDUCED_MOTION_MAX_MS);
      expect(statesOnly(transitions)).toEqual(["transforming", "robot", "reverting", "vehicle"]);
      expect(errors).toEqual([]);
    });
  });
});

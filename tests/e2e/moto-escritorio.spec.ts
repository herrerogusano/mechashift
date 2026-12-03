import { expect, test, type Locator, type Page } from "@playwright/test";

import { armAnimationCaptures, readAnimationCaptures, waitForAnimationFrames } from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import { DEFAULT_FINISH_ID, FINISHES, readGpuMemory } from "./utils/finishes";
import { productionDetails } from "./utils/production";
import { diffRatio, nonUniformRatio, type RgbaImage } from "./utils/pixels";
import {
  captureWhenSettled,
  openScene,
  readStateTransitions,
  recordStateTransitions,
  SLOW_SETTLE_TIMEOUT,
  statesOnly,
  STATE_TIMEOUT,
} from "./utils/transform";
/**
 * La moto en escritorio (proyecto «escritorio»): con cada uno de los siete
 * acabados, transformación completa con capturas distintas y animación real;
 * cambio de vehículo en vivo (atajo 2 y botón), bloqueado durante la
 * transformación, sin fugas de memoria de GPU. Los colores por zona de la moto
 * están en `moto-colores-escritorio.spec.ts`: separados, los fragmentos del CI
 * no acumulan todas las pruebas pesadas de la moto en uno solo.
 *
 * Todas las capturas son quietas (`captureWhenSettled`) o se toman dentro de la
 * página durante la ida (`armAnimationCaptures`): nada de lecturas síncronas
 * del lienzo durante una animación.
 */
const BIKE_TEST_TIMEOUT = 240_000;
/** Proporción mínima de píxeles distintos del primero: el lienzo tiene contenido. */
const MIN_NON_UNIFORM_RATIO = 0.05;
/** Proporción mínima de píxeles que cambian entre vehículo y robot (también con la misma cámara). */
const MIN_STATE_DIFF_RATIO = 0.05;
/** Proporción mínima de cambio entre dos capturas durante la animación. */
const MIN_ANIMATION_DIFF_RATIO = 0.01;
/** Fotogramas y separación mínima en tiempo real entre las dos capturas de la ida (como en `acabados.spec.ts`). */
const FRAMES_BETWEEN_ANIMATION_CAPTURES = 2;
const MIN_ANIMATION_CAPTURE_SEPARATION_MS = 500;
/** Fotogramas que se dejan pasar tras fijar el deslizador antes de capturar. */
const FRAMES_AFTER_SEEK = 3;
/** Vueltas coche → moto → coche en la prueba de fugas de memoria. */
const MEMORY_LAPS = 3;

const PROGRESS_SLIDER = { name: "Progreso de la transformación" } as const;

function annotate(type: string, value: number): void {
  test.info().annotations.push({ type, description: value.toFixed(4) });
}

function settled(page: Page, scene: Locator): Promise<RgbaImage> {
  return captureWhenSettled(page, scene, SLOW_SETTLE_TIMEOUT);
}

/**
 * Progreso con el cuerpo montado y la cabeza casi arriba, pero con los ojos y
 * su luz todavía apagados (se encienden a partir de 0,9). Comparar 0 con este
 * progreso mide solo las poses: entre 0 y 1, la luz de los ojos cambia por sí
 * sola un 1,5 % de la imagen aunque ninguna pieza se mueva (medido con las
 * poses de robot iguales a las de vehículo).
 */
const EYES_OFF_PROGRESS = "0.89";

async function seek(page: Page, scene: Locator, progress: "0" | "1" | typeof EYES_OFF_PROGRESS): Promise<RgbaImage> {
  await page.getByRole("slider", PROGRESS_SLIDER).fill(progress);
  // Entre 0 y 1 el deslizador deja el estado en reposo de vehículo.
  await expect(scene).toHaveAttribute("data-transform-state", progress === "1" ? "robot" : "vehicle");
  await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
  return settled(page, scene);
}

test.describe("moto en escritorio", () => {
  test.describe.configure({ timeout: BIKE_TEST_TIMEOUT });

  for (const finish of FINISHES) {
    // Con el acabado por defecto, también en el subconjunto de producción.
    test(`moto · ${finish.name}: transforma y vuelve sin errores, con capturas distintas y animación real`, finish.id === DEFAULT_FINISH_ID ? productionDetails() : {}, async ({
      page,
    }) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, `/?vehicle=bike&finish=${finish.id}&debug=1`, { stableFrames: false });
      await expect(scene).toHaveAttribute("data-vehicle", "bike");
      await expect(scene).toHaveAttribute("data-finish", finish.id);

      // Transformación: lienzo con contenido, dos capturas distintas durante la ida y robot distinto.
      const vehicle = await settled(page, scene);
      annotate("vehículo: nonUniformRatio", nonUniformRatio(vehicle));
      expect(nonUniformRatio(vehicle)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
      await recordStateTransitions(scene);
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

      // Vuelta a la moto.
      await page.getByRole("button", { name: "Volver" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
      expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
      await expect(scene).toHaveAttribute("data-vehicle", "bike");

      // Misma cámara (encuadre fijo del diagnóstico): vehículo frente a robot, y frente al robot
      // montado con los ojos apagados (solo cambian las poses). Tras la vuelta el deslizador ya
      // está en 0 y rellenarlo con 0 no lo mueve: el primer paso es 1, que fija el encuadre.
      const robotSameCamera = await seek(page, scene, "1");
      const vehicleSameCamera = await seek(page, scene, "0");
      const assembled = await seek(page, scene, EYES_OFF_PROGRESS);
      annotate("misma cámara, vehículo frente a robot: diffRatio", diffRatio(vehicleSameCamera, robotSameCamera));
      annotate("misma cámara y ojos apagados, vehículo frente a robot montado: diffRatio", diffRatio(vehicleSameCamera, assembled));
      expect(diffRatio(vehicleSameCamera, robotSameCamera)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
      expect(diffRatio(vehicleSameCamera, assembled)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
      expect(errors).toEqual([]);
    });
  }

  test("el atajo 2 y el botón Moto cambian el vehículo en vivo, como vehículo y como robot, y no durante la transformación", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const car = page.getByRole("radio", { name: "Coche" });
    const bike = page.getByRole("radio", { name: "Moto" });
    await expect(scene).toHaveAttribute("data-vehicle", "car");

    // Vehículo: atajo 2, botón Coche y botón Moto.
    await page.keyboard.press("2");
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await expect(bike).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("img", { name: /una moto/ })).toBeVisible();
    await car.click();
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await bike.click();
    await expect(scene).toHaveAttribute("data-vehicle", "bike");

    // Durante la transformación no cambia: el grupo se desactiva y ni el atajo ni el clic actúan.
    await recordStateTransitions(scene);
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "transforming");
    await expect(car).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("1");
    // Playwright no hace clic en un control `aria-disabled`: se despacha el clic directamente.
    await car.dispatchEvent("click");
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await expect(car).not.toHaveAttribute("aria-disabled", "true");

    // Robot: el cambio es en vivo y el robot sigue siendo robot.
    await page.keyboard.press("1");
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await expect(scene).toHaveAttribute("data-transform-state", "robot");
    await bike.click();
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    expect(errors).toEqual([]);
  });

  test("cambiar entre coche y moto libera los recursos de GPU del rig anterior", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1", { stableFrames: false });
    const car = await readGpuMemory(page, "car");
    test.info().annotations.push({ type: "memoria inicial (coche)", description: JSON.stringify(car) });
    let bikeMemory: Awaited<ReturnType<typeof readGpuMemory>> | null = null;
    let firstLapPrograms: number | null = null;
    for (let lap = 1; lap <= MEMORY_LAPS; lap += 1) {
      await page.keyboard.press("2");
      await expect(scene).toHaveAttribute("data-vehicle", "bike");
      const bike = await readGpuMemory(page, "bike");
      await page.keyboard.press("1");
      await expect(scene).toHaveAttribute("data-vehicle", "car");
      const after = await readGpuMemory(page, "car");
      test.info().annotations.push({
        type: `vuelta ${lap}`,
        description: `moto ${JSON.stringify(bike)} · coche ${JSON.stringify(after)}`,
      });
      // Geometrías y texturas: las de cada rig, sin crecer entre vueltas.
      bikeMemory ??= bike;
      expect(bike.geometries).toBe(bikeMemory.geometries);
      expect(bike.textures).toBe(bikeMemory.textures);
      expect(after.geometries).toBe(car.geometries);
      expect(after.textures).toBe(car.textures);
      // Programas: la caché de three.js puede crecer en la primera vuelta, no después.
      firstLapPrograms ??= after.programs;
      expect(after.programs).toBe(firstLapPrograms);
      expect(bike.programs).toBeLessThanOrEqual(firstLapPrograms);
    }
    expect(errors).toEqual([]);
  });

  test("?vehicle= desconocido cae en el coche sin errores", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    for (const raw of ["plane", "moto"]) {
      const scene = await openScene(page, `/?vehicle=${raw}`, { stableFrames: false });
      await expect(scene).toHaveAttribute("data-vehicle", "car");
    }
    expect(errors).toEqual([]);
  });
});

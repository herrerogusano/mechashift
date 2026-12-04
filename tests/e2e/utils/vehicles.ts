import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

import { armAnimationCaptures, readAnimationCaptures, waitForAnimationFrames } from "./canvas";
import { diffRatio, nonUniformRatio, type RgbaImage } from "./pixels";
import {
  annotateCycle,
  captureWhenSettled,
  openScene,
  readStateTransitions,
  recordStateTransitions,
  SLOW_SETTLE_TIMEOUT,
  statesOnly,
  STATE_TIMEOUT,
} from "./transform";
import { checkCanvasResolution } from "./resolution";
import { farthestColor, openColorEditor, readColors, typeHex, ZONE_INDEX, ZONES, type ZoneId } from "./ui";

/**
 * Comprobaciones de un vehículo en el navegador, las mismas que la moto
 * (`moto-escritorio.spec.ts`, `moto-colores-escritorio.spec.ts` y
 * `moto-movil.spec.ts`), parametrizadas por vehículo para el camión y el caza.
 * Los nombres se duplican a propósito: la prueba comprueba la interfaz, no
 * importa la aplicación.
 *
 * Todas las capturas son quietas (`captureWhenSettled`) o se toman dentro de la
 * página durante la ida (`armAnimationCaptures`): nada de lecturas síncronas del
 * lienzo durante una animación.
 */

export const VEHICLES = [
  { id: "car", name: "Coche", key: "1", phrase: "un coche" },
  { id: "bike", name: "Moto", key: "2", phrase: "una moto" },
  { id: "truck", name: "Camión", key: "3", phrase: "un camión" },
  { id: "jet", name: "Caza", key: "4", phrase: "un caza" },
] as const;

export type Vehicle = (typeof VEHICLES)[number];
export type VehicleId = Vehicle["id"];

export function vehicle(id: VehicleId): Vehicle {
  const found = VEHICLES.find((v) => v.id === id);
  if (!found) throw new Error(`Vehículo desconocido: ${id}`);
  return found;
}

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
/**
 * Progreso con el cuerpo montado y la cabeza casi arriba, pero con los ojos y
 * su luz todavía apagados (se encienden a partir de 0,9): comparar 0 con este
 * progreso mide solo las poses (como en `moto-escritorio.spec.ts`).
 */
const EYES_OFF_PROGRESS = "0.89";
/**
 * Cambio mínimo al cambiar el color de una zona: el del coche y la moto, unos
 * 30 píxeles de la captura de 256 px de ancho.
 * Medido con el lienzo a 640 × 360 (todos los acabados salvo el low-poly): Luces
 * 0,0015–0,87 en el camión y el caza; a tamaño real (low-poly), 0,0014 y 0,0021.
 */
const MIN_ZONE_DIFF_RATIO = 0.0008;
/** Diferencia máxima entre dos capturas quietas seguidas sin cambiar nada (control de ruido). */
const MAX_NOISE_DIFF_RATIO = 0.0002;
/**
 * Margen mínimo entre el punto más alto del robot y el borde superior del
 * lienzo, como fracción de su altura (el de `moto-movil.spec.ts`).
 */
export const MIN_TOP_MARGIN = 0.02;

const PROGRESS_SLIDER = { name: "Progreso de la transformación" } as const;

function annotate(testInfo: TestInfo, type: string, value: number): void {
  testInfo.annotations.push({ type, description: value.toFixed(4) });
}

function settled(page: Page, scene: Locator): Promise<RgbaImage> {
  return captureWhenSettled(page, scene, SLOW_SETTLE_TIMEOUT);
}

async function seek(page: Page, scene: Locator, progress: "0" | "1" | typeof EYES_OFF_PROGRESS): Promise<RgbaImage> {
  await page.getByRole("slider", PROGRESS_SLIDER).fill(progress);
  // Entre 0 y 1 el deslizador deja el estado en reposo de vehículo.
  await expect(scene).toHaveAttribute("data-transform-state", progress === "1" ? "robot" : "vehicle");
  await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
  return settled(page, scene);
}

/**
 * CA4: con un vehículo y un acabado, transforma y vuelve con la secuencia de
 * estados completa, dos capturas distintas durante la ida, vehículo y robot
 * distintos (también con la misma cámara) y el lienzo con contenido.
 */
export async function checkTransformCycle(page: Page, testInfo: TestInfo, id: VehicleId, finishId: string): Promise<void> {
  const scene = await openScene(page, `/?vehicle=${id}&finish=${finishId}&debug=1`, { stableFrames: false });
  await checkCanvasResolution(page, scene, testInfo);
  await expect(scene).toHaveAttribute("data-vehicle", id);
  await expect(scene).toHaveAttribute("data-finish", finishId);

  const vehicleImage = await settled(page, scene);
  annotate(testInfo, "vehículo: nonUniformRatio", nonUniformRatio(vehicleImage));
  expect(nonUniformRatio(vehicleImage)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
  await recordStateTransitions(scene);
  await armAnimationCaptures(scene, FRAMES_BETWEEN_ANIMATION_CAPTURES, MIN_ANIMATION_CAPTURE_SEPARATION_MS);
  await page.getByRole("button", { name: "Transformar" }).click();
  const during = await readAnimationCaptures(page, STATE_TIMEOUT);
  testInfo.annotations.push({
    type: "capturas durante la ida (inicio y fin de cada una, ms desde el comienzo)",
    description: during.timesMs.map((t) => t.toFixed(0)).join(" / "),
  });
  testInfo.annotations.push({
    type: "fotogramas de la ida · mayor hueco (ms) · segunda captura separada",
    description: `${during.frames} · ${during.maxGapMs.toFixed(0)} · ${during.separated ? "sí" : "no"}`,
  });
  // Con un solo fotograma en la ida no hay dos capturas que comparar: falla con un mensaje claro.
  expect(
    during.frames,
    `la ida solo dibujó ${during.frames} fotograma(s) (mayor hueco ${during.maxGapMs.toFixed(0)} ms): hacen falta 2 para comprobar que hay animación`,
  ).toBeGreaterThanOrEqual(2);
  expect(during.states).toEqual(["transforming", "transforming"]);
  annotate(testInfo, "durante la transformación: diffRatio", diffRatio(during.first, during.second));
  expect(diffRatio(during.first, during.second)).toBeGreaterThan(MIN_ANIMATION_DIFF_RATIO);

  await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
  const robot = await settled(page, scene);
  annotate(testInfo, "robot: nonUniformRatio", nonUniformRatio(robot));
  annotate(testInfo, "vehículo frente a robot: diffRatio", diffRatio(vehicleImage, robot));
  expect(nonUniformRatio(robot)).toBeGreaterThan(MIN_NON_UNIFORM_RATIO);
  expect(diffRatio(vehicleImage, robot)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);

  await page.getByRole("button", { name: "Volver" }).click();
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
  expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
  await expect(scene).toHaveAttribute("data-vehicle", id);

  // Misma cámara (encuadre fijo del diagnóstico): tras la vuelta el deslizador ya está en 0 y
  // rellenarlo con 0 no lo mueve; el primer paso es 1, que fija el encuadre.
  const robotSameCamera = await seek(page, scene, "1");
  const vehicleSameCamera = await seek(page, scene, "0");
  const assembled = await seek(page, scene, EYES_OFF_PROGRESS);
  annotate(testInfo, "misma cámara, vehículo frente a robot: diffRatio", diffRatio(vehicleSameCamera, robotSameCamera));
  annotate(testInfo, "misma cámara y ojos apagados, vehículo frente a robot montado: diffRatio", diffRatio(vehicleSameCamera, assembled));
  expect(diffRatio(vehicleSameCamera, robotSameCamera)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
  expect(diffRatio(vehicleSameCamera, assembled)).toBeGreaterThan(MIN_STATE_DIFF_RATIO);
}

/** Cambia una zona a un color muy distinto del actual y devuelve el cambio medido en el lienzo. */
async function changeZone(page: Page, scene: Locator, zone: ZoneId, label: string, before: RgbaImage) {
  const index = ZONE_INDEX[zone];
  const colors = await readColors(scene);
  const next = farthestColor(colors[index] ?? "#000000");
  await typeHex(page, label, next);
  const expected = [...colors];
  expected[index] = next;
  await expect(scene).toHaveAttribute("data-colors", expected.join(","));
  const after = await settled(page, scene);
  return { after, change: diffRatio(before, after), color: next };
}

/**
 * CA5: con un vehículo y un acabado, cada una de las cuatro zonas cambia
 * `data-colors` y el lienzo como vehículo, y Luces también como robot.
 */
export async function checkZoneColors(page: Page, testInfo: TestInfo, id: VehicleId, finishId: string): Promise<void> {
  const scene = await openScene(page, `/?vehicle=${id}&finish=${finishId}&debug=1`, { stableFrames: false });
  await checkCanvasResolution(page, scene, testInfo);
  await expect(scene).toHaveAttribute("data-vehicle", id);
  await openColorEditor(page);
  let previous = await settled(page, scene);

  // Control: sin cambiar nada, dos capturas quietas apenas difieren (el umbral no es ruido).
  await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
  const noise = diffRatio(previous, await settled(page, scene));
  annotate(testInfo, "control sin cambios: diffRatio", noise);
  expect(noise).toBeLessThanOrEqual(MAX_NOISE_DIFF_RATIO);

  for (const zone of ZONES) {
    const { after, change, color } = await changeZone(page, scene, zone.id, zone.label, previous);
    annotate(testInfo, `vehículo · ${zone.label} → ${color}: diffRatio`, change);
    expect(change, `${id} · ${finishId} · ${zone.label}`).toBeGreaterThan(MIN_ZONE_DIFF_RATIO);
    previous = after;
  }

  // Robot (pose fijada con el deslizador de diagnóstico): la zona Luces tiñe los ojos y las luces.
  await page.getByRole("slider", PROGRESS_SLIDER).fill("1");
  await expect(scene).toHaveAttribute("data-transform-state", "robot");
  await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
  const robot = await settled(page, scene);
  const { change, color } = await changeZone(page, scene, "lights", "Luces", robot);
  annotate(testInfo, `robot · Luces → ${color}: diffRatio`, change);
  expect(change, `${id} · ${finishId} · robot · Luces`).toBeGreaterThan(MIN_ZONE_DIFF_RATIO);
}

/** Caja del rig en pantalla, en fracciones del lienzo (0 arriba o a la izquierda). */
export interface ScreenBounds {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * Caja del rig en pantalla que publica el diagnóstico con el progreso
 * `progress` (por defecto `1.000`, la transformación terminada): espera a dos
 * muestras distintas (`data-sample`) seguidas, las dos medidas en un fotograma
 * con ese progreso (`data-progress`), que den lo mismo. Leer la misma muestra
 * dos veces no basta: con pocos fotogramas por segundo, la última publicada al
 * llegar a `robot` puede ser de un fotograma anterior al plano final de la
 * cámara épica.
 */
export async function readRigBounds(page: Page, progress: "0.000" | "1.000" = "1.000"): Promise<ScreenBounds> {
  return (await readRigFrame(page, progress)).bounds;
}

/** Centro de la plataforma (eje de la órbita) en pantalla, en fracciones del lienzo. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Como `readRigBounds`, pero devuelve además el centro de la plataforma en
 * pantalla, medido en la misma muestra que la caja.
 */
export async function readRigFrame(
  page: Page,
  progress: "0.000" | "1.000" = "1.000",
): Promise<{ bounds: ScreenBounds; platform: ScreenPoint }> {
  const element = page.getByTestId("rig-bounds");
  const seen: { sample: string; value: string }[] = [];
  const sides = ["top", "bottom", "left", "right", "platform-x", "platform-y"] as const;
  await expect
    .poll(
      async () => {
        const [sample, measured, ...values] = await Promise.all(
          ["sample", "progress", ...sides].map((name) => element.getAttribute(`data-${name}`)),
        );
        if (sample === null || sample === undefined || measured !== progress || values.some((v) => v === null || v === undefined)) {
          seen.length = 0;
          return false;
        }
        if (seen.at(-1)?.sample === sample) return false;
        seen.push({ sample, value: values.join(",") });
        const [previous, latest] = seen.slice(-2);
        return previous !== undefined && latest !== undefined && previous.value === latest.value;
      },
      { timeout: 60_000, intervals: [250] },
    )
    .toBe(true);
  const [top, bottom, left, right, x, y] = (seen.at(-1)?.value ?? "").split(",").map(Number);
  return {
    bounds: { top: top ?? NaN, bottom: bottom ?? NaN, left: left ?? NaN, right: right ?? NaN },
    platform: { x: x ?? NaN, y: y ?? NaN },
  };
}

/**
 * CA7: en el perfil de móvil, transforma y vuelve con toques, con la calidad
 * reducida, y el robot termina entero dentro del lienzo por arriba (caja del
 * rig proyectada con la cámara final del ritmo épico).
 */
export async function checkMobileCycle(page: Page, testInfo: TestInfo, id: VehicleId, finishId: string): Promise<void> {
  const scene = await openScene(page, `/?vehicle=${id}&finish=${finishId}&debug=1`, { stableFrames: false });
  await checkCanvasResolution(page, scene, testInfo);
  await expect(scene).toHaveAttribute("data-vehicle", id);
  await expect(scene).toHaveAttribute("data-finish", finishId);
  await expect(scene).toHaveAttribute("data-quality", "low");

  await recordStateTransitions(scene);
  await page.getByRole("button", { name: "Transformar" }).tap();
  await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });

  const bounds = await readRigBounds(page);
  testInfo.annotations.push({ type: "robot en pantalla (arriba · abajo)", description: `${bounds.top} · ${bounds.bottom}` });
  expect(bounds.top).toBeGreaterThan(MIN_TOP_MARGIN);
  expect(bounds.bottom).toBeGreaterThan(bounds.top);

  await page.getByRole("button", { name: "Volver" }).tap();
  await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
  expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
  await annotateCycle(page, testInfo);
  await expect(scene).toHaveAttribute("data-vehicle", id);
}

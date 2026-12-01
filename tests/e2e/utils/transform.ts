import { expect, type Locator, type Page } from "@playwright/test";

import { captureCanvas, waitForAnimationFrames } from "./canvas";
import { diffRatio, type RgbaImage } from "./pixels";

/** Tiempo máximo para que la escena dibuje su primer fotograma (SwiftShader compila los shaders). */
export const SCENE_READY_TIMEOUT = 45_000;
/** Tiempo máximo para llegar a un estado final (`robot` o `vehicle`). */
export const STATE_TIMEOUT = 20_000;

/**
 * Entrada del registro con su instante (`performance.now()`, ms): un cambio de
 * `data-transform-state` (su valor) o una acción del usuario (`INPUT_EVENT`).
 */
export interface StateTransition {
  readonly state: string;
  readonly at: number;
}

/** Marca del registro para un clic o una pulsación de la barra espaciadora. */
export const INPUT_EVENT = "input";

const RECORDER_KEY = "__transformTransitions";

/**
 * Registra en la página cada cambio de `data-transform-state` del escenario
 * (con un `MutationObserver`) y cada clic o pulsación de la barra espaciadora
 * (en fase de captura, antes de que la aplicación la procese), para medir
 * duraciones sin esperas fijas.
 */
export async function recordStateTransitions(scene: Locator): Promise<void> {
  await scene.evaluate(
    (node, { key, input }) => {
      const log: { state: string; at: number }[] = [];
      Reflect.set(window, key, log);
      new MutationObserver(() => {
        log.push({ state: node.getAttribute("data-transform-state") ?? "", at: performance.now() });
      }).observe(node, { attributes: true, attributeFilter: ["data-transform-state"] });
      const mark = () => log.push({ state: input, at: performance.now() });
      window.addEventListener("click", mark, { capture: true });
      window.addEventListener(
        "keydown",
        (event) => {
          if (event.code === "Space" && !event.repeat) mark();
        },
        { capture: true },
      );
    },
    { key: RECORDER_KEY, input: INPUT_EVENT },
  );
}

export async function readStateTransitions(page: Page): Promise<StateTransition[]> {
  return page.evaluate((key) => {
    const log: unknown = Reflect.get(window, key);
    return Array.isArray(log) ? (log as { state: string; at: number }[]) : [];
  }, RECORDER_KEY);
}

/** Solo los cambios de estado, sin las acciones del usuario. */
export function statesOnly(transitions: readonly StateTransition[]): string[] {
  return transitions.filter((t) => t.state !== INPUT_EVENT).map((t) => t.state);
}

/**
 * Duración (ms) desde la acción número `occurrence` del usuario (empezando en
 * 0) hasta el primer estado `to` posterior.
 */
export function durationFromInput(transitions: readonly StateTransition[], to: string, occurrence = 0): number {
  const start = transitions.filter((t) => t.state === INPUT_EVENT)[occurrence];
  const end = start ? transitions.find((t) => t.state === to && t.at >= start.at) : undefined;
  if (!start || !end) {
    throw new Error(`No se registró la acción ${occurrence} → ${to}: ${JSON.stringify(transitions)}`);
  }
  return end.at - start.at;
}

/** Abre la página y espera a que el lienzo tenga su primer fotograma. */
export async function openScene(page: Page, path = "/"): Promise<Locator> {
  await page.goto(path);
  const scene = page.getByTestId("scene");
  await expect(scene).toHaveAttribute("data-webgl", "ready", { timeout: SCENE_READY_TIMEOUT });
  return scene;
}

/** Proporción máxima de píxeles que cambian entre dos capturas para dar la imagen por quieta. */
export const SETTLED_DIFF_RATIO = 0.002;
/** Fotogramas entre las capturas que comprueban si la imagen está quieta. */
const SETTLE_FRAMES = 8;

/**
 * Espera a que la imagen deje de cambiar (sacudida, chispas y amortiguación de
 * la cámara terminadas) y devuelve la última captura.
 */
export async function captureWhenSettled(page: Page, scene: Locator): Promise<RgbaImage> {
  let previous = await captureCanvas(scene);
  let latest = previous;
  await expect
    .poll(
      async () => {
        await waitForAnimationFrames(page, SETTLE_FRAMES);
        latest = await captureCanvas(scene);
        const change = diffRatio(previous, latest);
        previous = latest;
        return change;
      },
      { timeout: STATE_TIMEOUT, intervals: [0] },
    )
    .toBeLessThan(SETTLED_DIFF_RATIO);
  return latest;
}

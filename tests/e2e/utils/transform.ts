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
      // Instantes de cada fotograma, para diagnosticar parones (huecos entre fotogramas).
      const frames: number[] = [];
      Reflect.set(window, `${key}Frames`, frames);
      const tick = (time: number) => {
        frames.push(time);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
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

/**
 * Mayor hueco (ms) entre dos fotogramas consecutivos registrados desde
 * `recordStateTransitions`. Solo es diagnóstico: se anota en el informe para
 * distinguir un parón del navegador de una animación mal medida.
 */
export async function maxFrameGap(page: Page): Promise<string> {
  const { gap, at } = await page.evaluate((key) => {
    const frames: unknown = Reflect.get(window, `${key}Frames`);
    let best = { gap: 0, at: 0 };
    if (!Array.isArray(frames)) return best;
    for (let i = 1; i < frames.length; i += 1) {
      const gapMs = Number(frames[i]) - Number(frames[i - 1]);
      if (gapMs > best.gap) best = { gap: gapMs, at: Number(frames[i - 1]) };
    }
    return best;
  }, RECORDER_KEY);
  const firstInput = (await readStateTransitions(page)).find((t) => t.state === INPUT_EVENT);
  const since = firstInput ? `, empieza ${(at - firstInput.at).toFixed(0)} ms después de la primera acción` : "";
  return `${gap.toFixed(0)} ms${since}`;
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

/** Fotogramas seguidos sin parones que se exigen antes de interactuar. */
export const STABLE_FRAMES = 30;
/** Hueco máximo entre fotogramas (ms) para contarlos como seguidos sin parón. */
export const MAX_STABLE_FRAME_GAP_MS = 250;

/**
 * Espera a que el navegador encadene `STABLE_FRAMES` fotogramas sin ningún
 * hueco mayor que `MAX_STABLE_FRAME_GAP_MS`. Con WebGL por software y el
 * navegador compartido entre pruebas, el proceso de la GPU puede pararse más
 * de un segundo en el primer segundo tras la carga (medido en Linux: un hueco
 * de 1,2 s en 1 de cada 5 cargas tras cerrar el contexto de la prueba
 * anterior, ninguno si se espera a un bucle estable). Ese parón no es de la
 * aplicación y no debe contarse en las duraciones medidas.
 */
export async function waitForStableFrames(page: Page): Promise<void> {
  await page.evaluate(
    ({ needed, maxGap }) =>
      new Promise<void>((resolve) => {
        let streak = 0;
        let last = -1;
        const tick = (time: number) => {
          streak = last >= 0 && time - last <= maxGap ? streak + 1 : 0;
          last = time;
          if (streak >= needed) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { needed: STABLE_FRAMES, maxGap: MAX_STABLE_FRAME_GAP_MS },
  );
}

/**
 * Abre la página y espera a que la escena esté lista (la GPU ha terminado el
 * primer fotograma) y su bucle de render sea estable.
 */
export async function openScene(page: Page, path = "/"): Promise<Locator> {
  await page.goto(path);
  const scene = page.getByTestId("scene");
  await expect(scene).toHaveAttribute("data-webgl", "ready", { timeout: SCENE_READY_TIMEOUT });
  await waitForStableFrames(page);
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

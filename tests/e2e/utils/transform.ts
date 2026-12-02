import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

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

/** Ritmo de fotogramas desde la primera acción del usuario. */
export interface FrameStats {
  /** Mayor hueco entre dos fotogramas consecutivos, en ms. */
  readonly maxGapMs: number;
  /** Instante del mayor hueco respecto a la primera acción, en ms. */
  readonly maxGapAfterInputMs: number;
  /** Fotogramas por segundo medios. */
  readonly fps: number;
  readonly frames: number;
}

/**
 * Ritmo de fotogramas registrado por `recordStateTransitions` desde la primera
 * acción del usuario (clic o barra espaciadora) hasta ahora.
 */
export async function frameStatsSinceFirstInput(page: Page): Promise<FrameStats> {
  const firstInput = (await readStateTransitions(page)).find((t) => t.state === INPUT_EVENT);
  if (!firstInput) throw new Error("No se registró ninguna acción del usuario");
  return page.evaluate(
    ({ key, from }) => {
      const raw: unknown = Reflect.get(window, `${key}Frames`);
      const frames = (Array.isArray(raw) ? raw.map(Number) : []).filter((t) => t >= from);
      let maxGapMs = 0;
      let maxGapAt = from;
      for (let i = 1; i < frames.length; i += 1) {
        const gap = (frames[i] ?? 0) - (frames[i - 1] ?? 0);
        if (gap > maxGapMs) {
          maxGapMs = gap;
          maxGapAt = frames[i - 1] ?? from;
        }
      }
      const span = frames.length > 1 ? (frames.at(-1) ?? 0) - (frames[0] ?? 0) : 0;
      return {
        maxGapMs,
        maxGapAfterInputMs: maxGapAt - from,
        fps: span > 0 ? ((frames.length - 1) * 1000) / span : 0,
        frames: frames.length,
      };
    },
    { key: RECORDER_KEY, from: firstInput.at },
  );
}

/**
 * Anota en el informe la duración de la ida y de la vuelta de un ciclo completo
 * y el ritmo de fotogramas durante el ciclo. Devuelve las medidas.
 */
export async function annotateCycle(
  page: Page,
  testInfo: TestInfo,
): Promise<{ forwardMs: number; backMs: number; frames: FrameStats }> {
  const transitions = await readStateTransitions(page);
  const forwardMs = durationFromInput(transitions, "robot", 0);
  const backMs = durationFromInput(transitions, "vehicle", 1);
  const frames = await frameStatsSinceFirstInput(page);
  testInfo.annotations.push(
    { type: "ida (ms)", description: forwardMs.toFixed(0) },
    { type: "vuelta (ms)", description: backMs.toFixed(0) },
    { type: "fps durante el ciclo", description: frames.fps.toFixed(1) },
    {
      type: "mayor hueco entre fotogramas",
      description: `${frames.maxGapMs.toFixed(0)} ms, empieza ${frames.maxGapAfterInputMs.toFixed(0)} ms después de la primera acción`,
    },
  );
  return { forwardMs, backMs, frames };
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
 * Si el ritmo habitual de fotogramas ya es lento (acabados con postproceso en
 * SwiftShader), un hueco cuenta como parón cuando supera este múltiplo de la
 * mediana de los últimos huecos.
 */
export const STALL_FACTOR = 2.5;
/** Tiempo máximo de la espera de fotogramas estables, con mensaje propio si se agota. */
export const STABLE_FRAMES_TIMEOUT = 40_000;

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
  const outcome = await page.evaluate(
    ({ needed, maxGap, stallFactor, timeout }) =>
      new Promise<{ ok: boolean; streak: number; worstGap: number }>((resolve) => {
        let streak = 0;
        let last = -1;
        let worstGap = 0;
        const recent: number[] = [];
        const started = performance.now();
        const tick = (time: number) => {
          if (last >= 0) {
            const gap = time - last;
            worstGap = Math.max(worstGap, gap);
            // Con acabados pesados, SwiftShader dibuja a pocos fotogramas por segundo de forma
            // sostenida: un parón es un hueco mucho mayor que el ritmo habitual, no solo > maxGap.
            const sorted = [...recent].sort((a, b) => a - b);
            const median = sorted.length > 0 ? (sorted[Math.floor(sorted.length / 2)] ?? 0) : gap;
            const allowed = Math.max(maxGap, stallFactor * median);
            streak = gap <= allowed ? streak + 1 : 0;
            recent.push(gap);
            if (recent.length > 10) recent.shift();
          }
          last = time;
          if (streak >= needed) resolve({ ok: true, streak, worstGap });
          else if (time - started > timeout) resolve({ ok: false, streak, worstGap });
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    {
      needed: STABLE_FRAMES,
      maxGap: MAX_STABLE_FRAME_GAP_MS,
      stallFactor: STALL_FACTOR,
      timeout: STABLE_FRAMES_TIMEOUT,
    },
  );
  if (!outcome.ok) {
    throw new Error(
      `El bucle de render no encadenó ${STABLE_FRAMES} fotogramas sin parones en ${STABLE_FRAMES_TIMEOUT} ms ` +
        `(racha máxima al final: ${outcome.streak}; mayor hueco: ${outcome.worstGap.toFixed(0)} ms). ` +
        "El entorno es demasiado lento o la escena se para.",
    );
  }
}

export interface OpenSceneOptions {
  /**
   * Esperar además a un bucle de render sin parones. Imprescindible antes de
   * medir duraciones; las pruebas que solo comprueban estados o capturas
   * quietas (`captureWhenSettled`) pueden omitirlo.
   */
  readonly stableFrames?: boolean;
}

/**
 * Abre la página y espera a que la escena esté lista (la GPU ha terminado el
 * primer fotograma con el acabado activo) y, por defecto, a que su bucle de
 * render sea estable.
 */
export async function openScene(page: Page, path = "/", options: OpenSceneOptions = {}): Promise<Locator> {
  await page.goto(path);
  const scene = page.getByTestId("scene");
  await expect(scene).toHaveAttribute("data-webgl", "ready", { timeout: SCENE_READY_TIMEOUT });
  await expect(scene).toHaveAttribute("data-finish-ready", "true", { timeout: SCENE_READY_TIMEOUT });
  if (options.stableFrames ?? true) await waitForStableFrames(page);
  return scene;
}

/**
 * Espera a que el acabado activo sea `finishId` y a que la GPU haya terminado
 * su primer fotograma (compilación de sus shaders incluida).
 */
export async function waitForFinish(scene: Locator, finishId: string): Promise<void> {
  await expect(scene).toHaveAttribute("data-finish", finishId);
  await expect(scene).toHaveAttribute("data-finish-ready", "true", { timeout: SCENE_READY_TIMEOUT });
}

/** Proporción máxima de píxeles que cambian entre dos capturas para dar la imagen por quieta. */
export const SETTLED_DIFF_RATIO = 0.002;
/** Fotogramas entre las capturas que comprueban si la imagen está quieta. */
const SETTLE_FRAMES = 8;

/**
 * Tiempo máximo para que la imagen se quede quieta con un acabado pesado. La
 * simulación avanza como mucho 0,05 s por fotograma (como la referencia): a
 * 2 fps, chispas y sacudida tardan unos 20 fotogramas (10 s) en apagarse.
 */
export const SLOW_SETTLE_TIMEOUT = 60_000;

/**
 * Espera a que la imagen deje de cambiar (sacudida, chispas y amortiguación de
 * la cámara terminadas) y devuelve la última captura.
 */
export async function captureWhenSettled(page: Page, scene: Locator, timeout: number = STATE_TIMEOUT): Promise<RgbaImage> {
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
      { timeout, intervals: [0] },
    )
    .toBeLessThan(SETTLED_DIFF_RATIO);
  return latest;
}

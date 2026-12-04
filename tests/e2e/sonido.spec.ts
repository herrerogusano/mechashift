import { expect, test, type Page } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { openScene, STATE_TIMEOUT } from "./utils/transform";

/**
 * Sonido sincronizado con el progreso real (CA4 de la tarea 06b).
 *
 * La prueba instrumenta Web Audio antes de que cargue la página: cuenta los
 * `AudioContext` creados y anota cada `start()` de una fuente con la hora del
 * reloj de audio y el progreso que muestra en ese momento la barra de la
 * telemetría (el mismo valor que acaba de dibujar la escena). Con `?debug=1`,
 * la aplicación publica además cada suceso de sonido (`mechashift:sound`) con
 * su umbral; la prueba lo cruza con el progreso leído de la barra, no con el
 * que dice la aplicación.
 */

/** Holgura del progreso leído en la barra (se escribe con todos sus decimales). */
const PROGRESS_EPSILON = 1e-6;
/** Tiempo para que suene el último suceso tras llegar al estado de reposo (un fotograma o dos). */
const LAST_EVENT_TIMEOUT = 15_000;
/** Fuentes de audio mínimas que programa la ida completa (servos, golpes, subida, ojos e impacto). */
const MIN_FORWARD_SOURCES = 40;
/**
 * Lo más lejos en el futuro del reloj de audio que se programa un sonido, en
 * segundos: el margen de la aplicación (10 ms) más el escalonado de los sucesos
 * de un mismo fotograma (hasta 120 ms), con holgura. Un sonido programado por
 * adelantado con su hora en la partitura (lo que hacía el motor anterior)
 * estaría segundos por delante.
 */
const MAX_SCHEDULE_AHEAD = 0.25;

interface LoggedEvent {
  readonly id: string;
  readonly kind: string;
  readonly threshold: number;
  readonly direction: 1 | -1;
  readonly progress: number;
  readonly when: number;
  readonly contextTime: number;
  /** Progreso de la barra de la telemetría al recibir el suceso. */
  readonly bar: number | null;
  /** Reloj de audio al recibir el suceso. */
  readonly now: number | null;
}

interface LoggedStart {
  readonly when: number;
  readonly now: number;
  readonly bar: number | null;
}

interface AudioLog {
  readonly created: number;
  readonly state: string | null;
  readonly starts: readonly LoggedStart[];
  readonly events: readonly LoggedEvent[];
}

declare global {
  interface Window {
    __audioLog?: {
      created: number;
      context: AudioContext | null;
      starts: LoggedStart[];
      events: LoggedEvent[];
    };
  }
}

async function instrumentAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: NonNullable<Window["__audioLog"]> = { created: 0, context: null, starts: [], events: [] };
    window.__audioLog = log;
    const bar = (): number | null => {
      const element = document.querySelector<HTMLElement>(".hud-tele-bar > span");
      const match = element ? /scaleX\(([^)]+)\)/.exec(element.style.transform) : null;
      return match ? Number(match[1]) : null;
    };
    const Original = window.AudioContext;
    class InstrumentedAudioContext extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        log.created += 1;
        log.context = this;
      }
    }
    window.AudioContext = InstrumentedAudioContext;
    for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
      if (!Object.prototype.hasOwnProperty.call(proto, "start")) continue;
      const original = proto.start as (this: AudioScheduledSourceNode, when?: number, ...rest: number[]) => void;
      proto.start = function (this: AudioScheduledSourceNode, when = 0, ...rest: number[]) {
        log.starts.push({ when, now: this.context.currentTime, bar: bar() });
        original.call(this, when, ...rest);
      };
    }
    window.addEventListener("mechashift:sound", (event) => {
      const detail = (event as CustomEvent<Omit<LoggedEvent, "bar" | "now">>).detail;
      log.events.push({ ...detail, bar: bar(), now: log.context?.currentTime ?? null });
    });
  });
}

async function readLog(page: Page): Promise<AudioLog> {
  return page.evaluate(() => {
    const log = window.__audioLog;
    if (!log) throw new Error("Sin instrumentación de audio");
    return { created: log.created, state: log.context?.state ?? null, starts: [...log.starts], events: [...log.events] };
  });
}

/** Comprueba una tanda de sucesos: en orden de umbral, una vez cada uno y después de cruzar su umbral. */
function expectSynchronized(events: readonly LoggedEvent[], direction: 1 | -1, first: string, last: string): void {
  expect(events.length, "sucesos de sonido").toBeGreaterThan(5);
  expect(events[0]?.kind).toBe(first);
  expect(events.at(-1)?.kind).toBe(last);
  const ids = events.map((e) => e.id);
  expect(new Set(ids).size, "cada suceso una sola vez").toBe(ids.length);
  for (let i = 1; i < events.length; i += 1) {
    const step = direction * ((events[i]?.threshold ?? 0) - (events[i - 1]?.threshold ?? 0));
    expect(step, `${events[i]?.id} después de ${events[i - 1]?.id}`).toBeGreaterThanOrEqual(0);
  }
  for (const event of events) {
    const label = `${event.id} (umbral ${event.threshold})`;
    expect(event.bar, `${label}: progreso en la barra`).not.toBeNull();
    const bar = event.bar ?? NaN;
    // El progreso que se ve ya ha cruzado el umbral: el sonido no se adelanta a la imagen.
    if (direction === 1) expect(bar, `${label}: la barra ya lo ha cruzado`).toBeGreaterThanOrEqual(event.threshold - PROGRESS_EPSILON);
    else expect(bar, `${label}: la barra ya lo ha cruzado`).toBeLessThanOrEqual(event.threshold + PROGRESS_EPSILON);
    // Se programa para ya (en el reloj de audio, justo después de la hora en que se programó), no por adelantado.
    const ahead = event.when - event.contextTime;
    expect(ahead, `${label}: no se programa antes de ahora`).toBeGreaterThanOrEqual(0);
    expect(ahead, `${label}: no se programa por adelantado`).toBeLessThanOrEqual(MAX_SCHEDULE_AHEAD);
  }
}

test.describe("sonido sincronizado con la transformación", () => {
  test("el AudioContext solo se crea al activar el sonido, y cada suceso suena después de que el progreso cruce su umbral", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors = collectBrowserErrors(page);
    await instrumentAudio(page);
    const scene = await openScene(page, "/?debug=1");
    await expect(scene).toHaveAttribute("data-sound", "off");

    // Sin activar el sonido: una transformación completa, cambio de acabado con la tecla A y nada de audio.
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await page.keyboard.press("a");
    await expect(scene).toHaveAttribute("data-finish", "metalico-pulido");
    const silent = await readLog(page);
    expect(silent.created, "AudioContext antes de activar el sonido").toBe(0);
    expect(silent.starts).toEqual([]);
    expect(silent.events).toEqual([]);

    // Al activarlo, un único AudioContext.
    await page.getByRole("button", { name: "Sonido" }).click();
    await expect(scene).toHaveAttribute("data-sound", "on");
    expect((await readLog(page)).created).toBe(1);

    // Ida: los sucesos suenan al cruzar sus umbrales, hasta el impacto final.
    const before = (await readLog(page)).starts.length;
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect.poll(async () => (await readLog(page)).events.some((e) => e.kind === "impact"), { timeout: LAST_EVENT_TIMEOUT }).toBe(true);
    const forward = await readLog(page);
    const ida = forward.events.filter((e) => e.direction === 1);
    expectSynchronized(ida, 1, "launch", "impact");
    for (const kind of ["servo", "clank", "rise", "eyes"]) expect(ida.map((e) => e.kind), kind).toContain(kind);
    const starts = forward.starts.slice(before);
    expect(starts.length, "fuentes programadas en la ida").toBeGreaterThanOrEqual(MIN_FORWARD_SOURCES);
    for (const start of starts) {
      // El reloj de audio sigue corriendo mientras se programa un fotograma lento: se admite que la
      // hora quede un poco atrás (suena en el acto), pero no que se programe por adelantado.
      expect(start.when - start.now, "ninguna fuente se programa por adelantado").toBeLessThanOrEqual(MAX_SCHEDULE_AHEAD);
      expect(start.bar ?? 0, "ninguna fuente se programa antes de que empiece el movimiento").toBeGreaterThan(0);
    }

    // Vuelta: más corta, con los umbrales cruzados al bajar, hasta el aterrizaje.
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await expect.poll(async () => (await readLog(page)).events.some((e) => e.kind === "land"), { timeout: LAST_EVENT_TIMEOUT }).toBe(true);
    const back = (await readLog(page)).events.filter((e) => e.direction === -1);
    expectSynchronized(back, -1, "release", "land");

    testInfo.annotations.push({
      type: "sucesos (id · umbral · progreso en la barra · ms entre programarlo y sonar)",
      description: [...ida, ...back]
        .map((e) => `${e.id} · ${e.threshold.toFixed(3)} · ${(e.bar ?? NaN).toFixed(3)} · ${((e.when - e.contextTime) * 1000).toFixed(0)}`)
        .join(" | "),
    });
    testInfo.annotations.push({ type: "estado del AudioContext", description: String(forward.state) });

    // Al desactivarlo, no se crea otro contexto.
    await page.getByRole("button", { name: "Sonido" }).click();
    await expect(scene).toHaveAttribute("data-sound", "off");
    expect((await readLog(page)).created).toBe(1);
    expect(errors).toEqual([]);
  });
});

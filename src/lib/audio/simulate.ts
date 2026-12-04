/**
 * Simulación pura de un ciclo (ida, reposo y vuelta) fotograma a fotograma,
 * con la misma línea de tiempo que la aplicación (tiempo real, `remap` en la
 * ida y vuelta lineal) y el mismo planificador de sucesos. Sirve para las
 * pruebas del planificador y para grabar el sonido sin navegador interactivo
 * (`offline.ts`).
 */

import { clamp01 } from "@/lib/math";
import { EPIC_RHYTHM, remap, type EpicRhythm } from "@/lib/rhythm/epic";

import { revertScore, transformScore, type SoundEvent } from "./cues";
import { SoundEventTracker } from "./tracker";

type Window = readonly [number, number];

export interface SimulatedEvent {
  /** Segundos desde que empieza la ida (hora del fotograma en que se cruza el umbral). */
  readonly time: number;
  /** Progreso dibujado en ese fotograma. */
  readonly progress: number;
  readonly event: SoundEvent;
}

export interface CycleOptions {
  /** Fotogramas por segundo del dispositivo simulado. */
  readonly fps: number;
  /** Segundos en reposo como robot antes de volver. */
  readonly hold: number;
  /** Posición estéreo de cada pieza. */
  readonly pans?: readonly number[];
  readonly rhythm?: EpicRhythm;
}

export interface SimulatedCycle {
  readonly events: readonly SimulatedEvent[];
  /** Segundo en que empieza la vuelta. */
  readonly revertAt: number;
  /** Segundo en que termina la vuelta. */
  readonly end: number;
}

/** Progreso de la ida `t` segundos después de empezar (tiempo real, con `remap`). */
export function forwardProgress(t: number, rhythm: EpicRhythm = EPIC_RHYTHM): number {
  return remap(clamp01(t / rhythm.duration));
}

/** Progreso de la vuelta `t` segundos después de empezar (lineal). */
export function backwardProgress(t: number, rhythm: EpicRhythm = EPIC_RHYTHM): number {
  return clamp01(1 - t / rhythm.durationBack);
}

function run(
  tracker: SoundEventTracker,
  score: readonly SoundEvent[],
  from: number,
  start: number,
  duration: number,
  fps: number,
  progressAt: (t: number) => number,
  out: SimulatedEvent[],
): number {
  tracker.begin(score, from);
  const step = 1 / fps;
  // El primer fotograma tras empezar llega un paso después; el último, cuando ya ha terminado.
  let k = 1;
  for (;;) {
    const t = Math.min(k * step, duration);
    const progress = progressAt(t);
    for (const event of tracker.update(progress)) out.push({ time: start + k * step, progress, event });
    if (k * step >= duration) return start + k * step;
    k += 1;
  }
}

/** Simula ida, reposo y vuelta y devuelve los sucesos de sonido con la hora del fotograma en que suenan. */
export function simulateCycle(windows: readonly Window[], options: CycleOptions): SimulatedCycle {
  const rhythm = options.rhythm ?? EPIC_RHYTHM;
  const tracker = new SoundEventTracker();
  const events: SimulatedEvent[] = [];
  const forwardEnd = run(tracker, transformScore(windows, rhythm, options.pans), 0, 0, rhythm.duration, options.fps, (t) => forwardProgress(t, rhythm), events);
  const revertAt = forwardEnd + options.hold;
  const end = run(
    tracker,
    revertScore(windows, rhythm, options.pans),
    1,
    revertAt,
    rhythm.durationBack,
    options.fps,
    (t) => backwardProgress(t, rhythm),
    events,
  );
  return { events, revertAt, end };
}

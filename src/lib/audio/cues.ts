/**
 * Partitura del sonido sintetizado: qué suena y cuándo, como datos puros.
 *
 * La ida sigue el ritmo épico: un barrido al arrancar (la cámara empieza a
 * rodear), un servo cada vez que un grupo de piezas empieza a moverse (el
 * instante sale de su ventana temporal deshaciendo el remapeo con cámara
 * lenta), el zumbido de los ojos al encenderse y el golpe de encaje al
 * terminar. La vuelta, más corta y lineal, suena con servos y un aterrizaje.
 */

import { clamp01 } from "@/lib/math";
import { EPIC_RHYTHM, unmap, type EpicRhythm } from "@/lib/rhythm/epic";

export type CueKind = "whoosh" | "servo" | "eyes" | "lock" | "land" | "finish";

export interface SoundCue {
  /** Segundos desde el comienzo del cambio. */
  readonly at: number;
  readonly kind: CueKind;
  /** Multiplicador del tono (1 = tono base de la voz). */
  readonly pitch: number;
}

/** Separación mínima entre dos servos: los arranques más juntos suenan como uno. */
export const SERVO_MIN_GAP = 0.09;
/** Progreso en el que se encienden los ojos (final de la cámara lenta). */
export const EYES_ON_PROGRESS = EPIC_RHYTHM.slowMotion.to;
/** Tonos de los servos, en ciclo, para que no suenen todos iguales. */
const SERVO_PITCHES = [1, 1.18, 0.88, 1.32, 0.96] as const;

type Window = readonly [number, number];

function servoPitch(index: number): number {
  return SERVO_PITCHES[index % SERVO_PITCHES.length] ?? 1;
}

/** Quita los instantes demasiado cercanos al anterior que se conserva (entrada ordenada). */
function thin(times: readonly number[], minGap: number): number[] {
  const kept: number[] = [];
  for (const t of times) {
    const last = kept.at(-1);
    if (last === undefined || t - last >= minGap) kept.push(t);
  }
  return kept;
}

function byTime(a: SoundCue, b: SoundCue): number {
  return a.at - b.at;
}

/**
 * Partitura de la ida desde el progreso `fromProgress` (0 si empieza como
 * vehículo; mayor si se invierte una vuelta a mitad de camino).
 */
export function transformCues(
  windows: readonly Window[],
  fromProgress = 0,
  rhythm: EpicRhythm = EPIC_RHYTHM,
): SoundCue[] {
  const from = clamp01(fromProgress);
  const u0 = from <= 0 ? 0 : unmap(from);
  const timeOf = (p: number) => (unmap(p) - u0) * rhythm.duration;
  const starts = [...new Set(windows.map(([t0]) => t0))].filter((t0) => t0 >= from).sort((a, b) => a - b);
  const cues: SoundCue[] = thin(starts.map(timeOf), SERVO_MIN_GAP).map((at, i) => ({
    at,
    kind: "servo",
    pitch: servoPitch(i),
  }));
  if (from < 1) cues.push({ at: 0, kind: "whoosh", pitch: 1 });
  if (from < EYES_ON_PROGRESS) cues.push({ at: timeOf(EYES_ON_PROGRESS), kind: "eyes", pitch: 1 });
  cues.push({ at: (1 - u0) * rhythm.duration, kind: "lock", pitch: 1 });
  return cues.sort(byTime);
}

/** Partitura de la vuelta desde el progreso `fromProgress` (1 si empieza como robot). */
export function revertCues(
  windows: readonly Window[],
  fromProgress = 1,
  rhythm: EpicRhythm = EPIC_RHYTHM,
): SoundCue[] {
  const from = clamp01(fromProgress);
  // La vuelta es lineal: el progreso baja a razón de 1 / durationBack por segundo y una
  // pieza arranca cuando el progreso entra en su ventana por arriba (t1).
  const ends = [...new Set(windows.map(([, t1]) => t1))].filter((t1) => t1 <= from).sort((a, b) => b - a);
  const cues: SoundCue[] = thin(
    ends.map((t1) => (from - t1) * rhythm.durationBack),
    SERVO_MIN_GAP,
  ).map((at, i) => ({ at, kind: "servo", pitch: servoPitch(i) * 0.9 }));
  cues.push({ at: from * rhythm.durationBack, kind: "land", pitch: 1 });
  return cues.sort(byTime);
}

/** Partitura del fundido corto con movimiento reducido: un solo sonido suave al cambiar. */
export function reducedMotionCues(target: 0 | 1, fadeOut: number): SoundCue[] {
  return [{ at: fadeOut, kind: target === 1 ? "eyes" : "land", pitch: 1 }];
}

/** Partitura del cambio de acabado. */
export const FINISH_CUES: readonly SoundCue[] = [{ at: 0, kind: "finish", pitch: 1 }];

/**
 * Partitura del sonido: qué suena y en qué progreso, como datos puros.
 *
 * Cada suceso de sonido lleva un umbral de `progress` y un sentido: suena
 * cuando el progreso dibujado cruza ese umbral (ver `tracker.ts`), no a una
 * hora fijada de antemano. Así el sonido no se adelanta a la imagen aunque el
 * dispositivo dibuje pocos fotogramas por segundo.
 *
 * Ida (el progreso sube, ritmo épico):
 * - `launch` al arrancar: barrido de aire que acompaña a la cámara y un
 *   retumbo hidráulico durante el tramo rápido;
 * - `servo` cuando arranca un grupo de piezas (inicio de sus ventanas);
 * - `clank` cuando encaja un grupo de piezas (fin de sus ventanas): golpe
 *   metálico con cuerpo grave;
 * - `rise` durante la cámara lenta, mientras sube la cabeza;
 * - `eyes` cuando se encienden los ojos (final de la cámara lenta);
 * - `impact` al encajar del todo: sub-grave y cola de reverberación.
 *
 * Vuelta (el progreso baja, lineal y más corta): `release` al soltar, `servo`
 * cuando cada grupo empieza a volver (fin de sus ventanas), `settle` cuando
 * llega a su pose de vehículo (inicio de sus ventanas) y `land` al aterrizar.
 *
 * Con movimiento reducido, un solo sonido suave (`fade`) cuando cambia la pose.
 *
 * Las duraciones de los sonidos sostenidos salen del ritmo (el tiempo real que
 * tarda el progreso en ir de un umbral a otro): la línea de tiempo va en tiempo
 * real aunque haya pocos fotogramas (`enableRealTimeTicker`).
 */

import { clamp01 } from "@/lib/math";
import { EPIC_RHYTHM, unmap, type EpicRhythm } from "@/lib/rhythm/epic";

export type SoundKind = "launch" | "servo" | "clank" | "rise" | "eyes" | "impact" | "release" | "settle" | "land" | "fade";

/** Sentido del progreso: 1 en la ida (sube), -1 en la vuelta (baja). */
export type SoundDirection = 1 | -1;

export interface SoundEvent {
  /** Identificador único dentro de la partitura. */
  readonly id: string;
  readonly kind: SoundKind;
  /** Progreso que debe cruzar el dibujo para que suene. */
  readonly threshold: number;
  readonly direction: SoundDirection;
  /** Duración del sonido en segundos (los sostenidos duran lo que dura su tramo). */
  readonly duration: number;
  /** Tamaño del grupo de piezas (0–1): más piezas, golpe más grande. */
  readonly weight: number;
  /** Multiplicador del tono, para que los grupos no suenen todos iguales. */
  readonly pitch: number;
  /** Posición estéreo (-1 izquierda, 1 derecha). */
  readonly pan: number;
}

type Window = readonly [number, number];

/**
 * Umbral del primer suceso de cada sentido: el progreso tiene que haberse
 * movido para que suene (con 0 o 1 exactos sonaría antes del primer fotograma
 * con movimiento).
 */
export const START_EPSILON = 1e-3;
/** Separación mínima, en segundos reales, entre dos sucesos del mismo tipo: los más juntos suenan como uno. */
export const MIN_EVENT_GAP = 0.14;
/** Duración máxima del zumbido de un servo, en segundos. */
const MAX_SERVO_SECONDS = 1.1;
/** Progreso en el que se encienden los ojos (final de la cámara lenta). */
export const EYES_ON_PROGRESS = EPIC_RHYTHM.slowMotion.to;
/** Umbral del sonido del fundido con movimiento reducido: la pose cambia a mitad del fundido. */
export const FADE_THRESHOLD = 0.5;
/** Tonos y posiciones de los grupos, en ciclo. */
const GROUP_PITCHES = [1, 1.12, 0.9, 1.25, 0.95, 1.06, 0.84] as const;
const GROUP_PANS = [-0.35, 0.3, -0.15, 0.45, -0.45, 0.15, 0] as const;
/** Duración de los sonidos sin tramo propio, en segundos. */
const SHORT_SECONDS = { eyes: 1.2, impact: 2.6, release: 0.5, land: 1.4, fade: 0.8 } as const;

/** Grupo de piezas que suenan juntas: el primer umbral que se cruza y cuántas piezas lo forman. */
interface Group {
  readonly threshold: number;
  readonly count: number;
  /** Segundos que tardan las piezas del grupo en moverse (media). */
  readonly motion: number;
}

/**
 * Agrupa umbrales (en el orden en que se cruzan) cuyo instante real queda a
 * menos de `MIN_EVENT_GAP` del primero del grupo.
 */
function groupThresholds(
  items: readonly { threshold: number; motion: number }[],
  timeOf: (p: number) => number,
): Group[] {
  const groups: { threshold: number; time: number; motions: number[] }[] = [];
  for (const item of items) {
    const time = timeOf(item.threshold);
    const last = groups.at(-1);
    if (last && time - last.time < MIN_EVENT_GAP) last.motions.push(item.motion);
    else groups.push({ threshold: item.threshold, time, motions: [item.motion] });
  }
  return groups.map((g) => ({
    threshold: g.threshold,
    count: g.motions.length,
    motion: g.motions.reduce((a, b) => a + b, 0) / g.motions.length,
  }));
}

function groupEvents(kind: SoundKind, direction: SoundDirection, groups: readonly Group[]): SoundEvent[] {
  const largest = Math.max(1, ...groups.map((g) => g.count));
  return groups.map((group, i) => ({
    id: `${kind}-${i + 1}`,
    kind,
    threshold: group.threshold,
    direction,
    duration: Math.min(MAX_SERVO_SECONDS, group.motion),
    weight: 0.35 + 0.65 * (group.count / largest),
    pitch: GROUP_PITCHES[i % GROUP_PITCHES.length] ?? 1,
    pan: GROUP_PANS[i % GROUP_PANS.length] ?? 0,
  }));
}

function single(kind: SoundKind, threshold: number, direction: SoundDirection, duration: number): SoundEvent {
  return { id: kind, kind, threshold, direction, duration, weight: 1, pitch: 1, pan: 0 };
}

/** Partitura de la ida (vehículo → robot) para las ventanas de un rig. */
export function transformScore(windows: readonly Window[], rhythm: EpicRhythm = EPIC_RHYTHM): SoundEvent[] {
  const timeOf = (p: number) => unmap(p) * rhythm.duration;
  const motion = ([t0, t1]: Window) => timeOf(t1) - timeOf(t0);
  const starts = [...windows]
    .map((w) => ({ threshold: Math.max(START_EPSILON, w[0]), motion: motion(w) }))
    .sort((a, b) => a.threshold - b.threshold);
  const ends = [...windows].map((w) => ({ threshold: w[1], motion: motion(w) })).sort((a, b) => a.threshold - b.threshold);
  const slow = rhythm.slowMotion;
  return [
    single("launch", START_EPSILON, 1, timeOf(slow.from)),
    ...groupEvents("servo", 1, groupThresholds(starts, timeOf)),
    ...groupEvents("clank", 1, groupThresholds(ends, timeOf)),
    single("rise", slow.from, 1, timeOf(slow.to) - timeOf(slow.from)),
    single("eyes", EYES_ON_PROGRESS, 1, SHORT_SECONDS.eyes),
    single("impact", 1, 1, SHORT_SECONDS.impact),
  ].sort(byCrossing);
}

/** Partitura de la vuelta (robot → vehículo): lineal, `durationBack` segundos de 1 a 0. */
export function revertScore(windows: readonly Window[], rhythm: EpicRhythm = EPIC_RHYTHM): SoundEvent[] {
  const timeOf = (p: number) => (1 - p) * rhythm.durationBack;
  const motion = ([t0, t1]: Window) => (t1 - t0) * rhythm.durationBack;
  // Al bajar, una pieza arranca al cruzar el fin de su ventana y llega al cruzar el inicio.
  const starts = [...windows]
    .map((w) => ({ threshold: Math.min(1 - START_EPSILON, w[1]), motion: motion(w) }))
    .sort((a, b) => b.threshold - a.threshold);
  const ends = [...windows]
    .map((w) => ({ threshold: Math.max(START_EPSILON, w[0]), motion: motion(w) }))
    .sort((a, b) => b.threshold - a.threshold);
  return [
    single("release", 1 - START_EPSILON, -1, SHORT_SECONDS.release),
    ...groupEvents("servo", -1, groupThresholds(starts, timeOf)),
    ...groupEvents("settle", -1, groupThresholds(ends, timeOf)),
    single("land", 0, -1, SHORT_SECONDS.land),
  ].sort(byCrossing);
}

/** Partitura del fundido corto con movimiento reducido: un solo sonido suave al cambiar de pose. */
export function reducedMotionScore(direction: SoundDirection): SoundEvent[] {
  return [single("fade", FADE_THRESHOLD, direction, SHORT_SECONDS.fade)];
}

/** Orden en que se cruzan los umbrales: creciente en la ida y decreciente en la vuelta. */
export function byCrossing(a: SoundEvent, b: SoundEvent): number {
  return a.direction * (a.threshold - b.threshold) || a.id.localeCompare(b.id);
}

/** `true` si al pasar de `from` a `to` el progreso cruza el umbral del suceso en su sentido. */
export function crosses(event: SoundEvent, from: number, to: number): boolean {
  const a = clamp01(from);
  const b = clamp01(to);
  return event.direction === 1 ? a < event.threshold && b >= event.threshold : a > event.threshold && b <= event.threshold;
}

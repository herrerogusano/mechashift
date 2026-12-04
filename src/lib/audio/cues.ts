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

import { clamp01, textRandom } from "@/lib/math";
import { EPIC_RHYTHM, remap, unmap, type EpicRhythm } from "@/lib/rhythm/epic";

export type SoundKind =
  | "launch"
  | "servo"
  | "micro"
  | "clank"
  | "rise"
  | "eyes"
  | "hush"
  | "impact"
  | "release"
  | "settle"
  | "land"
  | "fade";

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
  /**
   * Nivel relativo del suceso (1 normal). Durante la cámara lenta el movimiento
   * y los encajes bajan (`SLOW_MOTION_DUCK`) para que se note la tensión de la subida.
   */
  readonly intensity: number;
}

type Window = readonly [number, number];

/**
 * Silencio dramático antes del encaje final, en segundos: el suceso `hush`
 * baja todo a casi silencio este tiempo antes de que el progreso llegue a 1.
 */
export const HUSH_SECONDS = 0.13;
/** Nivel del movimiento y de los encajes durante la cámara lenta. */
export const SLOW_MOTION_DUCK = 0.3;
/** Desplazamiento lateral de una pieza (unidades del mundo) que se lleva al extremo del estéreo. */
const PAN_REACH = 1.4;
/** Apertura máxima del estéreo de una pieza (no del todo a un lado). */
const PAN_LIMIT = 0.85;

/**
 * Posición estéreo de una pieza según su posición lateral en el vehículo y en
 * el robot (media de las dos poses). Es una aproximación a su posición en
 * pantalla: con la cámara de tres cuartos y en órbita, el lado de cada pieza
 * se mantiene en buena parte de la ida.
 */
export function piecePan(vehicleX: number, robotX: number): number {
  const x = (vehicleX + robotX) / 2;
  return Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, (x / PAN_REACH) * PAN_LIMIT));
}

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
/** Microgolpes por segundo de movimiento en un grupo de peso 1. */
export const MICRO_RATE = 7;
/** Progreso en el que se encienden los ojos (final de la cámara lenta). */
export const EYES_ON_PROGRESS = EPIC_RHYTHM.slowMotion.to;
/** Umbral del sonido del fundido con movimiento reducido: la pose cambia a mitad del fundido. */
export const FADE_THRESHOLD = 0.5;
/**
 * Posiciones estéreo de reserva, si no se dan las de las piezas. El «tono» de
 * cada grupo no sigue un ciclo (formaría una melodía): es la masa del grupo
 * con una pequeña variación con semilla (`massPitch`).
 */
const FALLBACK_PANS = [-0.35, 0.3, -0.15, 0.45, -0.45, 0.15, 0] as const;
/** Variación aleatoria (con semilla) del registro de cada grupo, en ±. */
const PITCH_SPREAD = 0.12;
/** Duración de los sonidos sin tramo propio, en segundos. */
const SHORT_SECONDS = { impact: 3.2, release: 0.5, land: 1.4, fade: 0.8 } as const;

/** Pieza para la partitura: su ventana y su posición estéreo. */
interface Piece {
  readonly threshold: number;
  /** Progreso en el que termina de moverse (fin de su ventana en el sentido del cambio). */
  readonly end: number;
  readonly motion: number;
  readonly pan: number;
}

/** Grupo de piezas que suenan juntas: el primer umbral que se cruza, cuántas piezas y su posición media. */
interface Group {
  readonly threshold: number;
  /** Progreso en el que terminan de moverse sus piezas (media). */
  readonly end: number;
  readonly count: number;
  /** Segundos que tardan las piezas del grupo en moverse (media). */
  readonly motion: number;
  readonly pan: number;
}

/**
 * Agrupa umbrales (en el orden en que se cruzan) cuyo instante real queda a
 * menos de `MIN_EVENT_GAP` del primero del grupo.
 */
function groupThresholds(items: readonly Piece[], timeOf: (p: number) => number): Group[] {
  const groups: { threshold: number; time: number; members: Piece[] }[] = [];
  for (const item of items) {
    const time = timeOf(item.threshold);
    const last = groups.at(-1);
    if (last && time - last.time < MIN_EVENT_GAP) last.members.push(item);
    else groups.push({ threshold: item.threshold, time, members: [item] });
  }
  return groups.map((g) => ({
    threshold: g.threshold,
    end: g.members.reduce((a, b) => a + b.end, 0) / g.members.length,
    count: g.members.length,
    motion: g.members.reduce((a, b) => a + b.motion, 0) / g.members.length,
    pan: g.members.reduce((a, b) => a + b.pan, 0) / g.members.length,
  }));
}

/**
 * Registro de un grupo: más grave cuanto más pesado (más piezas), con una
 * variación pequeña con semilla para que no se repita ni forme una escala.
 */
function massPitch(kind: SoundKind, index: number, weight: number): number {
  const jitter = textRandom(`pitch:${kind}-${index}`)() * 2 - 1;
  return (1.15 - 0.3 * weight) * (1 + PITCH_SPREAD * jitter);
}

function groupEvents(
  kind: SoundKind,
  direction: SoundDirection,
  groups: readonly Group[],
  intensityOf: (threshold: number) => number,
): SoundEvent[] {
  const largest = Math.max(1, ...groups.map((g) => g.count));
  return groups.map((group, i) => {
    const weight = 0.35 + 0.65 * (group.count / largest);
    return {
      id: `${kind}-${i + 1}`,
      kind,
      threshold: group.threshold,
      direction,
      duration: Math.min(MAX_SERVO_SECONDS, group.motion),
      weight,
      pitch: massPitch(kind, i, weight),
      pan: group.pan,
      intensity: intensityOf(group.threshold),
    };
  });
}

/**
 * Microgolpes del movimiento (cerrojos, dientes de engranajes grandes, piezas
 * que topan): cada uno es un suceso con su propio umbral, repartido al azar
 * (con semilla) dentro del tramo de su grupo, así que suena cuando el progreso
 * dibujado lo cruza, como el resto, y no se programa por adelantado. Unos
 * `MICRO_RATE` por segundo de movimiento en un grupo de peso 1, con registro y
 * posición estéreo aleatorios, sin formar series que suban de tono.
 */
function microEvents(
  direction: SoundDirection,
  groups: readonly Group[],
  servos: readonly SoundEvent[],
  intensityOf: (threshold: number) => number,
): SoundEvent[] {
  const out: SoundEvent[] = [];
  groups.forEach((group, i) => {
    const servo = servos[i];
    if (!servo) return;
    // La semilla incluye el tramo y el tamaño del grupo: cada rig (y cada grupo) tiene su propia serie.
    const random = textRandom(`micro:${direction}:${i}:${group.threshold.toFixed(4)}:${group.end.toFixed(4)}:${group.count}`);
    const count = Math.max(1, Math.round(group.motion * MICRO_RATE * servo.weight));
    const span = group.end - group.threshold;
    for (let k = 0; k < count; k += 1) {
      const threshold = group.threshold + span * (0.05 + 0.9 * random());
      out.push({
        id: `micro-${i + 1}-${k + 1}`,
        kind: "micro",
        threshold,
        direction,
        duration: 0.2,
        weight: 0.25 + 0.35 * random(),
        pitch: 0.8 + 0.5 * random(),
        pan: Math.max(-1, Math.min(1, group.pan + (random() - 0.5) * 0.5)),
        intensity: intensityOf(threshold) * (0.5 + 0.5 * random()),
      });
    }
  });
  return out;
}

function single(kind: SoundKind, threshold: number, direction: SoundDirection, duration: number): SoundEvent {
  return { id: kind, kind, threshold, direction, duration, weight: 1, pitch: 1, pan: 0, intensity: 1 };
}

function pieces(
  windows: readonly Window[],
  pans: readonly number[] | undefined,
  threshold: (w: Window) => number,
  end: (w: Window) => number,
  motion: (w: Window) => number,
): Piece[] {
  return windows.map((w, i) => ({
    threshold: threshold(w),
    end: end(w),
    motion: motion(w),
    pan: pans?.[i] ?? FALLBACK_PANS[i % FALLBACK_PANS.length] ?? 0,
  }));
}

/**
 * Partitura de la ida (vehículo → robot) para las ventanas de un rig. `pans`
 * da la posición estéreo de cada pieza (`piecePan`), en el mismo orden.
 */
export function transformScore(
  windows: readonly Window[],
  rhythm: EpicRhythm = EPIC_RHYTHM,
  pans?: readonly number[],
): SoundEvent[] {
  const timeOf = (p: number) => unmap(p) * rhythm.duration;
  const motion = ([t0, t1]: Window) => timeOf(t1) - timeOf(t0);
  const slow = rhythm.slowMotion;
  // Durante la cámara lenta, el movimiento y los encajes bajan para que se oiga la subida.
  const intensityOf = (p: number) => (p >= slow.from ? SLOW_MOTION_DUCK : 1);
  const starts = pieces(windows, pans, (w) => Math.max(START_EPSILON, w[0]), (w) => w[1], motion).sort((a, b) => a.threshold - b.threshold);
  const ends = pieces(windows, pans, (w) => w[1], (w) => w[1], motion).sort((a, b) => a.threshold - b.threshold);
  const startGroups = groupThresholds(starts, timeOf);
  const servos = groupEvents("servo", 1, startGroups, intensityOf);
  // Silencio dramático: `HUSH_SECONDS` antes de llegar a 1.
  const hush = remap(1 - HUSH_SECONDS / rhythm.duration);
  return [
    single("launch", START_EPSILON, 1, timeOf(slow.from)),
    ...servos,
    ...microEvents(1, startGroups, servos, intensityOf),
    ...groupEvents("clank", 1, groupThresholds(ends, timeOf), intensityOf),
    single("rise", slow.from, 1, timeOf(slow.to) - timeOf(slow.from)),
    single("eyes", EYES_ON_PROGRESS, 1, timeOf(hush) - timeOf(EYES_ON_PROGRESS)),
    single("hush", hush, 1, HUSH_SECONDS),
    single("impact", 1, 1, SHORT_SECONDS.impact),
  ].sort(byCrossing);
}

/** Partitura de la vuelta (robot → vehículo): lineal, `durationBack` segundos de 1 a 0. */
export function revertScore(
  windows: readonly Window[],
  rhythm: EpicRhythm = EPIC_RHYTHM,
  pans?: readonly number[],
): SoundEvent[] {
  const timeOf = (p: number) => (1 - p) * rhythm.durationBack;
  const motion = ([t0, t1]: Window) => (t1 - t0) * rhythm.durationBack;
  const full = () => 1;
  // Al bajar, una pieza arranca al cruzar el fin de su ventana y llega al cruzar el inicio.
  const starts = pieces(windows, pans, (w) => Math.min(1 - START_EPSILON, w[1]), (w) => Math.max(START_EPSILON, w[0]), motion).sort(
    (a, b) => b.threshold - a.threshold,
  );
  const ends = pieces(windows, pans, (w) => Math.max(START_EPSILON, w[0]), (w) => Math.max(START_EPSILON, w[0]), motion).sort(
    (a, b) => b.threshold - a.threshold,
  );
  const startGroups = groupThresholds(starts, timeOf);
  const servos = groupEvents("servo", -1, startGroups, full);
  return [
    single("release", 1 - START_EPSILON, -1, SHORT_SECONDS.release),
    ...servos,
    ...microEvents(-1, startGroups, servos, full),
    ...groupEvents("settle", -1, groupThresholds(ends, timeOf), full),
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

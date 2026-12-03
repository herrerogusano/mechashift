/**
 * Ritmo «épico con cámara», trasladado de
 * `docs/design/ritmos/03-epico-camara.html` (objeto `RHYTHM` y su uso en el
 * núcleo común). Todo son datos y funciones puras.
 *
 * Convenciones:
 * - `u` es el tiempo normalizado del tween (0–1, lineal en el tiempo real).
 * - `p` es el progreso de la transformación que leen las piezas (`remap(u)`).
 */

import { clamp01, lerp, smoothRange, TAU, type Vec3 } from "@/lib/math";

/** Fotograma clave de la cámara épica para un progreso `p`. */
export interface EpicCameraKey {
  /** Fracción del giro de la cámara (0–1) entre el acimut inicial y el final. */
  readonly turn: number;
  /** Elevación objetivo, en radianes (negativa = contrapicado). */
  readonly el: number;
  /** Distancia objetivo al punto de mira. */
  readonly dist: number;
  /** Altura objetivo del punto de mira. */
  readonly ty: number;
  /** Mezcla (0–1) entre la cámara de partida y los valores objetivo. */
  readonly blend: number;
}

/** `power2.inOut` de la referencia (cúbica), usada para el giro de cámara. */
function cubicInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Fin del tramo rápido: en `u = 0,42` el cuerpo está montado (`p = 0,66`). */
const FAST_END_U = 0.42;
const SLOW_START_P = 0.66;
/** Fin de la cámara lenta: en `u = 0,85` la cabeza ha subido y los ojos se encienden (`p = 0,92`). */
const SLOW_END_U = 0.85;
const SLOW_END_P = 0.92;

export const EPIC_RHYTHM = {
  /** Duración de vehículo a robot, en segundos. */
  duration: 3.6,
  /** Duración de robot a vehículo, en segundos. */
  durationBack: 1.8,
  /** Intensidad de la sacudida de cámara al encajar (se multiplica por la del acabado). */
  lockShake: 0.24,
  /** Chispas por articulación al encajar. */
  lockSparks: 40,
  /** Destello al encajar. */
  flash: {
    peakOpacity: 0.9,
    duration: 0.9,
    ease: "power2.out",
    background:
      "radial-gradient(circle at 50% 45%, rgba(255,240,220,.95), rgba(255,160,80,.35) 45%, transparent 75%)",
  },
  /** Acimut final de la cámara (radianes): plano frontal ligeramente girado. */
  camEndAz: 0.45,
  /** Giro mínimo de la cámara durante la transformación (radianes). */
  camMinTravel: 2.4,
  /** Tramo de cámara lenta, en progreso `p`. */
  slowMotion: { from: SLOW_START_P, to: SLOW_END_P },
} as const;

export type EpicRhythm = typeof EPIC_RHYTHM;

/**
 * Remapeo del tiempo: rápido hasta que el cuerpo está montado, cámara lenta
 * mientras sube la cabeza y se encienden los ojos, y cierre.
 */
export function remap(u: number): number {
  const x = clamp01(u);
  if (x < FAST_END_U) return (x / FAST_END_U) * SLOW_START_P;
  if (x < SLOW_END_U) return SLOW_START_P + ((x - FAST_END_U) / (SLOW_END_U - FAST_END_U)) * (SLOW_END_P - SLOW_START_P);
  return SLOW_END_P + ((x - SLOW_END_U) / (1 - SLOW_END_U)) * (1 - SLOW_END_P);
}

/** Iteraciones de bisección de `unmap` (precisión ≈ 1e-9). */
const UNMAP_ITERATIONS = 30;

/** Inversa de `remap` por bisección: tiempo normalizado `u` para un progreso `p`. */
export function unmap(p: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < UNMAP_ITERATIONS; i += 1) {
    const mid = (lo + hi) / 2;
    if (remap(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Trayectoria de la cámara épica en función del progreso `p`. */
export function epicCamera(p: number): EpicCameraKey {
  return {
    turn: cubicInOut(clamp01((p - 0.04) / 0.96)),
    el: 0.07 - 0.13 * smoothRange(0.6, 0.95, p),
    dist: 9.2 + 3.8 * smoothRange(0.1, 0.75, p) - 1.3 * smoothRange(0.8, 1, p),
    ty: 0.7 + 1.5 * smoothRange(0.15, 0.85, p),
    blend: smoothRange(0, 0.12, p),
  };
}

/** Cámara en coordenadas esféricas alrededor del eje Y. */
export interface OrbitPose {
  /** Posición de la cámara. */
  readonly position: Vec3;
  /** Punto de mira (siempre sobre el eje Y). */
  readonly target: Vec3;
}

/**
 * Tramo de progreso en el que la escala del encuadre del rig (`scale`) pasa de
 * 1 a su valor: el mismo en el que sube el punto de mira hacia el robot.
 */
const SCALE_FROM = 0.15;
const SCALE_TO = 0.85;

/**
 * Crea la trayectoria de cámara épica a partir de la cámara que dejó el
 * usuario: parte de su acimut, elevación, distancia y altura de mira, gira al
 * menos `camMinTravel` y termina en el acimut `camEndAz` (contrapicado frontal).
 *
 * `scale` es la escala del encuadre del rig (`Rig.cameraScale`): con un robot
 * más alto que el del coche, la distancia y la altura de mira objetivo crecen
 * en esa proporción a medida que se forma el robot, así que el plano final es
 * el del coche con el robot a escala. Con 1, la trayectoria es la de la
 * referencia.
 */
export function createEpicCameraPath(
  start: OrbitPose,
  rhythm: EpicRhythm = EPIC_RHYTHM,
  scale: number = 1,
): (p: number) => OrbitPose {
  const off: Vec3 = [
    start.position[0] - start.target[0],
    start.position[1] - start.target[1],
    start.position[2] - start.target[2],
  ];
  const d0 = Math.hypot(off[0], off[1], off[2]);
  const az0 = Math.atan2(off[0], off[2]);
  const el0 = d0 > 0 ? Math.asin(off[1] / d0) : 0;
  const ty0 = start.target[1];
  let azEnd = rhythm.camEndAz;
  while (azEnd < az0 + rhythm.camMinTravel) azEnd += TAU;

  return (p) => {
    const k = epicCamera(p);
    const s = 1 + (scale - 1) * smoothRange(SCALE_FROM, SCALE_TO, p);
    const az = lerp(az0, azEnd, k.turn);
    const el = lerp(el0, k.el, k.blend);
    const dist = lerp(d0, k.dist * s, k.blend);
    const ty = lerp(ty0, k.ty * s, k.blend);
    return {
      target: [0, ty, 0],
      position: [Math.sin(az) * Math.cos(el) * dist, ty + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist],
    };
  };
}

/**
 * Factor de decaimiento de la sacudida por segundo: la amplitud se multiplica
 * por `SHAKE_DECAY_PER_SECOND ^ dt` en cada fotograma.
 */
export const SHAKE_DECAY_PER_SECOND = 0.0025;
/** Por debajo de esta amplitud la sacudida se considera terminada. */
export const SHAKE_EPSILON = 0.0005;

export function decayShake(amplitude: number, dt: number): number {
  const next = amplitude * Math.pow(SHAKE_DECAY_PER_SECOND, dt);
  return next > SHAKE_EPSILON ? next : 0;
}

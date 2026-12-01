/**
 * Pose de una pieza en función del progreso de la transformación.
 *
 * Funciones puras: sin efectos secundarios ni aleatoriedad. `poseAt(part, 0)`
 * es la pose de vehículo y `poseAt(part, 1)` la de robot.
 */

import { power3InOut, type EasingFn } from "@/lib/easing";
import { addVec3, clamp01, lerp, type Vec3 } from "@/lib/math";

import type { PartPose, RigPart } from "./types";

/** Distancia horizontal que se aparta la trayectoria cuando la pieza no define `arc`. */
const DEFAULT_ARC_OUT = 0.45;
/** Altura extra de la trayectoria cuando la pieza no define `arc`. */
const DEFAULT_ARC_UP = 0.35;
/** Por debajo de este cuadrado de distancia al eje Y no se normaliza la salida. */
const MIN_OUT_LENGTH_SQ = 1e-4;

/**
 * Punto de control de la curva de Bézier cuadrática que sigue la pieza:
 * punto medio entre poses más `arc`, o, si no hay `arc`, desplazado hacia
 * fuera (en horizontal, desde el eje Y) y hacia arriba.
 */
export function controlPoint(part: RigPart): Vec3 {
  const a = part.vehicle.position;
  const b = part.robot.position;
  const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  if (part.arc) {
    return addVec3(mid, part.arc);
  }
  let out: Vec3 = [a[0], 0, a[2]];
  const lengthSq = a[0] * a[0] + a[2] * a[2];
  if (lengthSq > MIN_OUT_LENGTH_SQ) {
    const k = DEFAULT_ARC_OUT / Math.sqrt(lengthSq);
    out = [a[0] * k, 0, a[2] * k];
  }
  return [mid[0] + out[0], mid[1] + out[1] + DEFAULT_ARC_UP, mid[2] + out[2]];
}

/**
 * Avance local (0–1, ya con la curva de frenado) de una pieza para un
 * progreso global: 0 antes de `t0`, 1 después de `t1`.
 */
export function localProgress(
  window: readonly [number, number],
  progress: number,
  easing: EasingFn = power3InOut,
): number {
  const [t0, t1] = window;
  const u = clamp01((progress - t0) / (t1 - t0));
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return easing(u);
}

/**
 * Pose de `part` para un `progress` global en `[0, 1]` (fuera de ese rango se
 * satura). La posición recorre una Bézier cuadrática entre la pose de vehículo,
 * el punto de control y la pose de robot; rotación y escala se interpolan
 * linealmente. `easing` es la curva de frenado del acabado.
 */
export function poseAt(part: RigPart, progress: number, easing: EasingFn = power3InOut): PartPose {
  const e = localProgress(part.window, Number.isFinite(progress) ? progress : 0, easing);
  const k = 1 - e;
  const a = part.vehicle.position;
  const b = part.robot.position;
  const c = controlPoint(part);
  const bezier = (i: 0 | 1 | 2) => k * k * a[i] + 2 * k * e * c[i] + e * e * b[i];
  const ra = part.vehicle.rotation;
  const rb = part.robot.rotation;
  return {
    position: [bezier(0), bezier(1), bezier(2)],
    rotation: [lerp(ra[0], rb[0], e), lerp(ra[1], rb[1], e), lerp(ra[2], rb[2], e)],
    scale: lerp(part.vehicle.scale, part.robot.scale, e),
  };
}

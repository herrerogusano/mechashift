/**
 * Encuadre normal de la cámara (núcleo común de las referencias de diseño):
 * cámara inicial y ajuste que acompaña a la transformación cuando no hay
 * trayectoria épica (vuelta al vehículo y movimiento reducido), sin pelear con
 * la órbita del usuario.
 */

import {
  addVec3,
  lengthVec3,
  rotateY,
  smoothRange,
  subVec3,
  withLength,
  type Vec3,
} from "@/lib/math";
import type { OrbitPose } from "@/lib/rhythm/epic";

export const FRAMING = {
  /** Acimut inicial de la cámara, en radianes. */
  initialAzimuth: 0.72,
  /** Elevación inicial de la cámara, en radianes. */
  initialElevation: 0.2,
  distanceVehicle: 11.5,
  distanceRobot: 13.5,
  targetYVehicle: 0.75,
  targetYRobot: 2.15,
  /** Giro horizontal que acompaña a la transformación completa, en radianes. */
  sweep: 0.32,
  /** Tramo de progreso en el que el encuadre pasa de vehículo a robot. */
  from: 0.1,
  to: 0.85,
} as const;

/** Restricciones de la órbita del usuario. */
export const ORBIT_LIMITS = {
  dampingFactor: 0.08,
  minDistance: 6,
  maxDistance: 24,
  minPolarAngle: Math.PI * 0.14,
  maxPolarAngle: Math.PI * 0.49,
  autoRotateSpeed: 0.55,
  /** Tiempo sin interacción tras el que vuelve el giro automático, en milisegundos. */
  autoRotateResumeMs: 7000,
} as const;

/** Fracción (0–1) del encuadre de robot para un progreso `p`. */
export function framingFactor(p: number): number {
  return smoothRange(FRAMING.from, FRAMING.to, p);
}

/** Cámara inicial (estado vehículo). */
export function initialCamera(): OrbitPose {
  const az = FRAMING.initialAzimuth;
  const el = FRAMING.initialElevation;
  const d = FRAMING.distanceVehicle;
  const ty = FRAMING.targetYVehicle;
  return {
    position: [Math.sin(az) * Math.cos(el) * d, ty + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d],
    target: [0, ty, 0],
  };
}

/**
 * Ajuste incremental del encuadre cuando el factor pasa de `f - df` a `f`:
 * alarga la distancia, sube el punto de mira y gira un poco (sin giro con
 * movimiento reducido). Conserva la órbita que haya elegido el usuario.
 * `sweep` es el giro total del acabado (por defecto, el del núcleo común).
 */
export function framingStep(
  camera: OrbitPose,
  df: number,
  reducedMotion: boolean,
  sweep: number = FRAMING.sweep,
): OrbitPose {
  const off = subVec3(camera.position, camera.target);
  const length = lengthVec3(off) + (FRAMING.distanceRobot - FRAMING.distanceVehicle) * df;
  const turned = rotateY(withLength(off, length), reducedMotion ? 0 : sweep * df);
  const target: Vec3 = [camera.target[0], camera.target[1] + (FRAMING.targetYRobot - FRAMING.targetYVehicle) * df, camera.target[2]];
  return { target, position: addVec3(target, turned) };
}

/** Campo de visión vertical: más abierto en pantallas verticales. */
export function fieldOfView(baseFov: number, aspect: number): number {
  return baseFov * (aspect < 0.8 ? 1.45 : 1);
}

/*
 * Encuadre en pantallas compactas (móvil): la barra inferior y la telemetría
 * tapan parte del lienzo. El rig se encaja en la zona que queda visible con
 * un ajuste de la proyección («lente»), sin mover la cámara: la órbita del
 * usuario, la trayectoria épica y el giro automático no cambian.
 */

/**
 * Zona del lienzo en la que debe caber el rig. `top` y `bottom` son fracciones
 * del alto del lienzo desde arriba (0 es el borde superior); `side`, el margen
 * lateral como fracción del ancho.
 */
export interface SafeArea {
  readonly top: number;
  readonly bottom: number;
  readonly side: number;
}

/**
 * Ajuste de la proyección: `zoom` (menor que 1 aleja la imagen) y `shift`,
 * desplazamiento vertical de la imagen hacia arriba como fracción del alto del
 * lienzo (es el `offsetY` de `PerspectiveCamera.setViewOffset` con un alto
 * total de 1).
 */
export interface Lens {
  readonly zoom: number;
  readonly shift: number;
}

/** Sin ajuste: la proyección del diseño (escritorio). */
export const NEUTRAL_LENS: Lens = { zoom: 1, shift: 0 };

/**
 * Extremos de la caja del rig proyectada en coordenadas normalizadas de
 * dispositivo (de -1 a 1, con la y hacia arriba), sin lente.
 */
export interface NdcExtents {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

/** Zoom máximo de la lente: en móvil el rig nunca se ve más grande que en el diseño. */
export const MAX_LENS_ZOOM = 1;

/**
 * Lente que encaja unos extremos en la zona visible: el zoom más grande (como
 * mucho `maxZoom`) con el que caben a lo alto y a lo ancho, y el
 * desplazamiento que los centra en vertical dentro de la zona. Con datos no
 * válidos devuelve la lente neutra.
 *
 * Con la lente, un punto en `y` (NDC) pasa a `zoom · y + 2 · shift`.
 */
export function fitLens(extents: NdcExtents, safe: SafeArea, maxZoom: number = MAX_LENS_ZOOM): Lens {
  const { minX, maxX, minY, maxY } = extents;
  const values = [minX, maxX, minY, maxY, safe.top, safe.bottom, safe.side, maxZoom];
  if (!values.every(Number.isFinite) || maxY <= minY || maxX <= minX || safe.bottom <= safe.top || maxZoom <= 0) {
    return NEUTRAL_LENS;
  }
  const yTop = 1 - 2 * safe.top;
  const yBottom = 1 - 2 * safe.bottom;
  const xLimit = 1 - 2 * Math.min(Math.max(safe.side, 0), 0.45);
  const halfWidth = Math.max(maxX, -minX);
  const zoomY = (yTop - yBottom) / (maxY - minY);
  const zoomX = halfWidth > 0 ? xLimit / halfWidth : maxZoom;
  const zoom = Math.min(maxZoom, zoomY, zoomX);
  const shift = ((yTop + yBottom) / 2 - (zoom * (maxY + minY)) / 2) / 2;
  return { zoom, shift };
}

/** Lente intermedia entre la de vehículo (`t = 0`) y la de robot (`t = 1`). */
export function mixLens(a: Lens, b: Lens, t: number): Lens {
  // Con esta forma, `t = 0` y `t = 1` dan exactamente `a` y `b`.
  return { zoom: a.zoom * (1 - t) + b.zoom * t, shift: a.shift * (1 - t) + b.shift * t };
}

/** Une los extremos de varias proyecciones. */
export function unionExtents(list: readonly NdcExtents[]): NdcExtents | null {
  if (list.length === 0) return null;
  return {
    minX: Math.min(...list.map((e) => e.minX)),
    maxX: Math.max(...list.map((e) => e.maxX)),
    minY: Math.min(...list.map((e) => e.minY)),
    maxY: Math.max(...list.map((e) => e.maxY)),
  };
}

/** Acimuts con los que se mide el rig para la lente (el giro automático los recorre todos). */
export const LENS_AZIMUTH_STEPS = 16;

/** La misma cámara girada alrededor del eje vertical de su punto de mira, en `steps` acimuts. */
export function aroundTarget(pose: OrbitPose, steps: number = LENS_AZIMUTH_STEPS): OrbitPose[] {
  const off = subVec3(pose.position, pose.target);
  return Array.from({ length: steps }, (_, i) => ({
    target: pose.target,
    position: addVec3(pose.target, rotateY(off, (i / steps) * Math.PI * 2)),
  }));
}

/**
 * Cámara tal como la deja la órbita del usuario en reposo: `OrbitControls`
 * limita el ángulo polar (y la distancia) en cada actualización, así que una
 * cámara por debajo de su límite (el contrapicado del plano final épico) sube
 * hasta él en el fotograma siguiente.
 */
export function clampToOrbit(pose: OrbitPose): OrbitPose {
  const off = subVec3(pose.position, pose.target);
  const distance = lengthVec3(off);
  if (distance === 0) return pose;
  const polar = Math.acos(Math.min(1, Math.max(-1, off[1] / distance)));
  const clampedPolar = Math.min(ORBIT_LIMITS.maxPolarAngle, Math.max(ORBIT_LIMITS.minPolarAngle, polar));
  const clampedDistance = Math.min(ORBIT_LIMITS.maxDistance, Math.max(ORBIT_LIMITS.minDistance, distance));
  const azimuth = Math.atan2(off[0], off[2]);
  const horizontal = Math.sin(clampedPolar) * clampedDistance;
  return {
    target: pose.target,
    position: addVec3(pose.target, [
      Math.sin(azimuth) * horizontal,
      Math.cos(clampedPolar) * clampedDistance,
      Math.cos(azimuth) * horizontal,
    ]),
  };
}

/**
 * Cámaras con las que se ve el rig en reposo, para calcular la lente (todas
 * con los límites de la órbita, `clampToOrbit`):
 * - vehículo: la inicial y la que deja la vuelta desde el plano final épico
 *   (más cerca que la inicial);
 * - robot: el plano final épico (`epicEnd`) y el encuadre de robot sin
 *   trayectoria épica (movimiento reducido).
 * Cada una en todos los acimuts, porque la cámara gira sola en reposo.
 */
export function lensCameraPoses(epicEnd: OrbitPose): { vehicle: OrbitPose[]; robot: OrbitPose[] } {
  const initial = clampToOrbit(initialCamera());
  const robotEnd = clampToOrbit(epicEnd);
  const afterRevert = clampToOrbit(framingStep(robotEnd, -1, false));
  const reducedRobot = clampToOrbit(framingStep(initial, 1, false));
  return {
    vehicle: [...aroundTarget(initial), ...aroundTarget(afterRevert)],
    robot: [...aroundTarget(robotEnd), ...aroundTarget(reducedRobot)],
  };
}

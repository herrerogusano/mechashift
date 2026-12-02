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

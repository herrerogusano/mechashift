/**
 * Utilidades para escribir rigs y kits como datos: constructores de
 * primitivas y reflejo de piezas laterales en el plano X = 0.
 */

import type { Vec3 } from "@/lib/math";

import type { ColorSlot, PartShape, Primitive } from "./types";

export interface ShapeOptions {
  readonly offset?: Vec3;
  readonly rotation?: Vec3;
  readonly scale?: Vec3;
  readonly slot?: ColorSlot;
}

function shape(primitive: Primitive, options: ShapeOptions = {}): PartShape {
  return { primitive, ...options };
}

export function box(width: number, height: number, depth: number, options?: ShapeOptions): PartShape {
  return shape({ kind: "box", width, height, depth }, options);
}

export function cylinder(radius: number, height: number, options?: ShapeOptions): PartShape {
  return shape({ kind: "cylinder", radius, height }, options);
}

export function pyramid(radius: number, height: number, options?: ShapeOptions): PartShape {
  return shape({ kind: "pyramid", radius, height }, options);
}

export function prism3(radius: number, height: number, options?: ShapeOptions): PartShape {
  return shape({ kind: "prism3", radius, height }, options);
}

export function cone(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  options?: ShapeOptions,
): PartShape {
  return shape({ kind: "cone", radiusTop, radiusBottom, height }, options);
}

/** Refleja una posición en el plano X = 0 cuando `side` es -1. */
export function mirrorPosition(p: Vec3, side: 1 | -1): Vec3 {
  return [p[0] * side, p[1], p[2]];
}

/** Refleja una rotación de Euler (XYZ) en el plano X = 0 cuando `side` es -1. */
export function mirrorRotation(r: Vec3, side: 1 | -1): Vec3 {
  return [r[0], r[1] * side, r[2] * side];
}

/** Refleja el desplazamiento y la rotación de una malla. */
export function mirrorShape(s: PartShape, side: 1 | -1): PartShape {
  return {
    ...s,
    ...(s.offset ? { offset: mirrorPosition(s.offset, side) } : {}),
    ...(s.rotation ? { rotation: mirrorRotation(s.rotation, side) } : {}),
  };
}

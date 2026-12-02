/**
 * Utilidades para escribir rigs y kits como datos: constructores de
 * primitivas y reflejo de piezas laterales en el plano X = 0.
 */

import type { Vec3 } from "@/lib/math";

import type { ColorSlot, PartPose, PartShape, Primitive, RigPart } from "./types";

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

/** Pose escrita a mano: la rotación y la escala son opcionales. */
export interface PoseInput {
  readonly position: Vec3;
  readonly rotation?: Vec3;
  readonly scale?: number;
}

export function pose(input: PoseInput): PartPose {
  return { position: input.position, rotation: input.rotation ?? [0, 0, 0], scale: input.scale ?? 1 };
}

/** Definición de una pieza (central, o la del lado derecho de una pareja). */
export interface PartInput {
  readonly id: string;
  readonly slot: ColorSlot;
  readonly shapes: readonly PartShape[];
  readonly vehicle: PoseInput;
  readonly robot: PoseInput;
  readonly window: readonly [number, number];
  readonly arc?: Vec3;
}

/** Pieza central (en el plano X = 0, sin pareja). */
export function centerPart(input: PartInput): RigPart {
  return {
    id: input.id,
    baseId: input.id,
    side: 0,
    slot: input.slot,
    shapes: input.shapes,
    vehicle: pose(input.vehicle),
    robot: pose(input.robot),
    window: input.window,
    ...(input.arc ? { arc: input.arc } : {}),
  };
}

/** Crea las piezas derecha (`R`) e izquierda (`L`) a partir de la definición del lado derecho. */
export function sidePair(input: PartInput): RigPart[] {
  return ([1, -1] as const).map((side) => {
    const mirrorPose = (p: PoseInput): PartPose =>
      pose({
        position: mirrorPosition(p.position, side),
        rotation: mirrorRotation(p.rotation ?? [0, 0, 0], side),
        ...(p.scale !== undefined ? { scale: p.scale } : {}),
      });
    return {
      id: `${input.id}${side > 0 ? "R" : "L"}`,
      baseId: input.id,
      side,
      slot: input.slot,
      shapes: input.shapes.map((s) => mirrorShape(s, side)),
      vehicle: mirrorPose(input.vehicle),
      robot: mirrorPose(input.robot),
      window: input.window,
      ...(input.arc ? { arc: mirrorPosition(input.arc, side) } : {}),
    };
  });
}

/**
 * Piezas laterales en el orden de la referencia del coche: primero todas las
 * del lado derecho y después todas las del izquierdo.
 */
export function buildSideParts(inputs: readonly PartInput[]): RigPart[] {
  const pairs = inputs.map(sidePair);
  return [...pairs.map((pair) => pair[0]), ...pairs.map((pair) => pair[1])].filter(
    (part): part is RigPart => part !== undefined,
  );
}

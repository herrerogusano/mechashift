/**
 * Contacto entre piezas de un rig, calculado a partir de sus primitivas: caja
 * alineada con los ejes (AABB) de cada pieza en una pose y separación entre
 * cajas. Sirve para comprobar en pruebas que las articulaciones del robot
 * (tobillo, rodilla, cadera…) se tocan, en cualquier rig.
 *
 * Las cajas son conservadoras: una malla girada ocupa su caja envolvente, así
 * que una separación de 0 indica que las cajas se tocan o se solapan.
 */

import type { Vec3 } from "@/lib/math";

import type { PartPose, PartShape, Primitive, RigPart } from "./types";

export interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/** Medias dimensiones de una primitiva en sus coordenadas locales (eje de los cilindros en Y). */
function halfExtents(primitive: Primitive): Vec3 {
  switch (primitive.kind) {
    case "box":
      return [primitive.width / 2, primitive.height / 2, primitive.depth / 2];
    case "cylinder":
    case "pyramid":
    case "prism3":
      return [primitive.radius, primitive.height / 2, primitive.radius];
    case "cone": {
      const r = Math.max(primitive.radiusTop, primitive.radiusBottom);
      return [r, primitive.height / 2, r];
    }
  }
}

/** Rotación de Euler en orden XYZ (la de three.js): `Rx · Ry · Rz · v`. */
export function rotateXYZ(v: Vec3, rotation: Vec3): Vec3 {
  const [rx, ry, rz] = rotation;
  // Rz
  let x = v[0] * Math.cos(rz) - v[1] * Math.sin(rz);
  let y = v[0] * Math.sin(rz) + v[1] * Math.cos(rz);
  let z = v[2];
  // Ry
  const x2 = x * Math.cos(ry) + z * Math.sin(ry);
  z = -x * Math.sin(ry) + z * Math.cos(ry);
  x = x2;
  // Rx
  const y2 = y * Math.cos(rx) - z * Math.sin(rx);
  z = y * Math.sin(rx) + z * Math.cos(rx);
  y = y2;
  return [x, y, z];
}

function shapeCorners(shape: PartShape): Vec3[] {
  const [hx, hy, hz] = halfExtents(shape.primitive);
  const scale = shape.scale ?? [1, 1, 1];
  const rotation = shape.rotation ?? [0, 0, 0];
  const offset = shape.offset ?? [0, 0, 0];
  const corners: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const local: Vec3 = [sx * hx * scale[0], sy * hy * scale[1], sz * hz * scale[2]];
        const r = rotateXYZ(local, rotation);
        corners.push([r[0] + offset[0], r[1] + offset[1], r[2] + offset[2]]);
      }
    }
  }
  return corners;
}

/** Caja de una pieza en una pose (por defecto, la de robot), con todas sus mallas. */
export function partBounds(part: RigPart, pose: PartPose = part.robot): Bounds {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const shape of part.shapes) {
    for (const corner of shapeCorners(shape)) {
      const scaled: Vec3 = [corner[0] * pose.scale, corner[1] * pose.scale, corner[2] * pose.scale];
      const r = rotateXYZ(scaled, pose.rotation);
      for (let i = 0; i < 3; i += 1) {
        const v = (r[i] ?? 0) + (pose.position[i] ?? 0);
        min[i] = Math.min(min[i] ?? Infinity, v);
        max[i] = Math.max(max[i] ?? -Infinity, v);
      }
    }
  }
  return { min, max };
}

/** Separación entre dos cajas (0 si se tocan o se solapan). */
export function boundsGap(a: Bounds, b: Bounds): number {
  let sum = 0;
  for (let i = 0; i < 3; i += 1) {
    const d = Math.max(0, (a.min[i] ?? 0) - (b.max[i] ?? 0), (b.min[i] ?? 0) - (a.max[i] ?? 0));
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Articulación vertical entre una pieza de arriba y otra de abajo: `gap` es la
 * distancia entre el borde inferior de la de arriba y el superior de la de
 * abajo (negativa si se meten una en otra) y `overlapsInPlan` indica si sus
 * cajas se cruzan vistas desde arriba (si no, una no apoya en la otra).
 */
export function verticalJoint(upper: Bounds, lower: Bounds): { gap: number; overlapsInPlan: boolean } {
  const overlapsInPlan =
    upper.min[0] < lower.max[0] && lower.min[0] < upper.max[0] && upper.min[2] < lower.max[2] && lower.min[2] < upper.max[2];
  return { gap: upper.min[1] - lower.max[1], overlapsInPlan };
}

/** Pieza de un rig por id (lanza si no existe, para que la prueba lo diga claro). */
export function partById(parts: readonly RigPart[], id: string): RigPart {
  const part = parts.find((p) => p.id === id);
  if (!part) throw new Error(`No existe la pieza «${id}»`);
  return part;
}

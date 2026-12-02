/**
 * Kits de detalle de los acabados: mallas decorativas que se añaden a piezas
 * existentes del rig y viajan con ellas, y retoques de proporción de una pieza
 * (por ejemplo, las ruedas grandes del juguete). No cambian ventanas ni poses
 * de robot.
 */

import { addVec3, type Vec3 } from "@/lib/math";

import { mirrorPosition, mirrorShape } from "./builders";
import type { PartShape, Rig, RigPart } from "./types";

/**
 * Entrada de un kit para la pieza `partId`. Si `partId` es el `baseId` de una
 * pareja lateral, se aplica a las dos piezas y se refleja en la izquierda.
 */
export interface KitAddition {
  readonly partId: string;
  /** Mallas que se añaden a la pieza. */
  readonly shapes?: readonly PartShape[];
  /**
   * Escala por eje de las mallas propias de la pieza (no de las que añade el
   * kit), multiplicada por la que ya tengan.
   */
  readonly scaleShapes?: Vec3;
  /** Desplazamiento de la pose de vehículo (se refleja en el lado izquierdo). */
  readonly vehicleOffset?: Vec3;
}

function multiplyScale(a: Vec3 | undefined, b: Vec3): Vec3 {
  const base = a ?? [1, 1, 1];
  return [base[0] * b[0], base[1] * b[1], base[2] * b[2]];
}

function applyToPart(part: RigPart, additions: readonly KitAddition[]): RigPart {
  if (additions.length === 0) return part;
  let shapes: readonly PartShape[] = part.shapes;
  let vehicle = part.vehicle;
  // Primero los retoques de las mallas propias, después las mallas nuevas (como la referencia).
  for (const addition of additions) {
    const scale = addition.scaleShapes;
    if (scale) shapes = shapes.map((s) => ({ ...s, scale: multiplyScale(s.scale, scale) }));
    if (addition.vehicleOffset) {
      const offset = part.side === -1 ? mirrorPosition(addition.vehicleOffset, -1) : addition.vehicleOffset;
      vehicle = { ...vehicle, position: addVec3(vehicle.position, offset) };
    }
  }
  const extra = additions.flatMap((addition) =>
    (addition.shapes ?? []).map((s) => (part.side === -1 && addition.partId === part.baseId ? mirrorShape(s, -1) : s)),
  );
  return { ...part, vehicle, shapes: extra.length === 0 ? shapes : [...shapes, ...extra] };
}

/** Devuelve un rig nuevo con el kit aplicado; el rig de entrada no se modifica. */
export function applyKit(rig: Rig, kit: readonly KitAddition[]): Rig {
  if (kit.length === 0) return rig;
  return {
    ...rig,
    parts: rig.parts.map((part) =>
      applyToPart(
        part,
        kit.filter((addition) => addition.partId === part.id || addition.partId === part.baseId),
      ),
    ),
  };
}

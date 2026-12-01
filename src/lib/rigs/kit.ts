/**
 * Kits de detalle de los acabados: mallas decorativas que se añaden a piezas
 * existentes del rig y viajan con ellas. No cambian poses ni ventanas.
 */

import { mirrorShape } from "./builders";
import type { PartShape, Rig } from "./types";

/**
 * Mallas que se añaden a la pieza `partId`. Si `partId` es el `baseId` de una
 * pareja lateral, se añaden a las dos piezas y se reflejan en la izquierda.
 */
export interface KitAddition {
  readonly partId: string;
  readonly shapes: readonly PartShape[];
}

/** Devuelve un rig nuevo con el kit aplicado; el rig de entrada no se modifica. */
export function applyKit(rig: Rig, kit: readonly KitAddition[]): Rig {
  if (kit.length === 0) return rig;
  return {
    ...rig,
    parts: rig.parts.map((part) => {
      const extra = kit
        .filter((addition) => addition.partId === part.id || addition.partId === part.baseId)
        .flatMap((addition) =>
          part.side === -1 && addition.partId === part.baseId
            ? addition.shapes.map((s) => mirrorShape(s, -1))
            : addition.shapes,
        );
      return extra.length === 0 ? part : { ...part, shapes: [...part.shapes, ...extra] };
    }),
  };
}

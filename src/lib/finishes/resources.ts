/**
 * Utilidades comunes de los acabados: registro de recursos de GPU para
 * liberarlos juntos y construcción del juego de materiales por ranura.
 */

import type { Material } from "three";

import { COLOR_SLOTS, type ColorSlot } from "@/lib/rigs/types";

import type { MaterialSet, SlotColors } from "./types";

interface Disposable {
  dispose(): void;
}

/**
 * Lleva la cuenta de geometrías, materiales, texturas y demás recursos que
 * crea un acabado para liberarlos todos a la vez (y una sola vez).
 */
export class ResourceTracker {
  private readonly items = new Set<Disposable>();
  private disposed = false;

  track<T extends Disposable>(item: T): T {
    this.items.add(item);
    return item;
  }

  get size(): number {
    return this.items.size;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const item of this.items) item.dispose();
    this.items.clear();
  }
}

/** Fábrica de un material para una ranura y su color. */
export type SlotMaterialFactory = (slot: ColorSlot, color: string) => Material;

/**
 * Crea un juego de materiales. `setup` prepara los recursos compartidos del
 * juego (texturas, registradas en `resources`) y devuelve la fábrica por
 * ranura; los materiales se registran aquí.
 */
export function buildMaterialSet(
  colors: SlotColors,
  setup: (resources: ResourceTracker) => SlotMaterialFactory,
): MaterialSet {
  const resources = new ResourceTracker();
  const factory = setup(resources);
  const entries = COLOR_SLOTS.map((slot) => [slot, resources.track(factory(slot, colors[slot]))] as const);
  return {
    materials: Object.fromEntries(entries) as Record<ColorSlot, Material>,
    dispose: () => resources.dispose(),
  };
}

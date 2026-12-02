/**
 * Utilidades comunes de los acabados: registro de recursos de GPU para
 * liberarlos juntos y construcción del juego de materiales por ranura.
 */

import type { Color, Material } from "three";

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

/**
 * Material de una ranura y cómo cambia de color en vivo. `tint` actualiza las
 * propiedades del material existente que dependen del color de la ranura.
 */
export interface SlotMaterial {
  readonly material: Material;
  tint(color: string): void;
}

type Colored = Material & { color: Color };
type Glowing = Colored & { emissive: Color };

/** El color de la ranura es el color base del material. */
export function tintBase(material: Colored): SlotMaterial {
  return { material, tint: (color) => material.color.set(color) };
}

/** El color de la ranura es a la vez el color base y el brillo propio (ojos, luces). */
export function tintGlow(material: Glowing): SlotMaterial {
  return {
    material,
    tint: (color) => {
      material.color.set(color);
      material.emissive.set(color);
    },
  };
}

/** El color de la ranura solo es el brillo propio; la base es fija (lava del infernal). */
export function tintEmissive(material: Glowing): SlotMaterial {
  return { material, tint: (color) => material.emissive.set(color) };
}

/** Fábrica de un material para una ranura y su color. */
export type SlotMaterialFactory = (slot: ColorSlot, color: string) => SlotMaterial;

/**
 * Crea un juego de materiales. `setup` prepara los recursos compartidos del
 * juego (texturas, registradas en `resources`) y devuelve la fábrica por
 * ranura; los materiales se registran aquí. Los colores se cambian después con
 * `setColors`, sobre los mismos materiales.
 */
export function buildMaterialSet(
  colors: SlotColors,
  setup: (resources: ResourceTracker) => SlotMaterialFactory,
): MaterialSet {
  const resources = new ResourceTracker();
  const factory = setup(resources);
  const slots = COLOR_SLOTS.map((slot) => {
    const entry = factory(slot, colors[slot]);
    resources.track(entry.material);
    return [slot, entry] as const;
  });
  return {
    materials: Object.fromEntries(slots.map(([slot, entry]) => [slot, entry.material])) as Record<ColorSlot, Material>,
    setColors(next) {
      for (const [slot, entry] of slots) entry.tint(next[slot]);
    },
    dispose: () => resources.dispose(),
  };
}

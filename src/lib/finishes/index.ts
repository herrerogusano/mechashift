/**
 * Registro de acabados y resolución de colores por ranura.
 */

import type { Material } from "three";

import { COLOR_SLOTS, type ColorSlot } from "@/lib/rigs/types";

import { LOW_POLY_PLANO } from "./low-poly-plano";
import type { ColorZone, Finish, FinishId, SlotColors, ZoneColors } from "./types";

export const FINISHES: Readonly<Record<FinishId, Finish>> = {
  "low-poly-plano": LOW_POLY_PLANO,
};

export const DEFAULT_FINISH_ID: FinishId = "low-poly-plano";

export function getFinish(id: FinishId): Finish {
  return FINISHES[id];
}

/**
 * Ranura del rig que pinta cada zona de color del usuario. La zona «luces u
 * ojos» pinta los ojos; los faros (`glow`), neumáticos y cristales los fija el
 * acabado.
 */
export const ZONE_SLOTS: Readonly<Record<ColorZone, ColorSlot>> = {
  body: "primary",
  details: "secondary",
  accent: "accent",
  lights: "eyes",
};

/** Color de cada ranura para un acabado y unas zonas de color. */
export function resolveSlotColors(finish: Finish, zones: ZoneColors = finish.defaultColors): SlotColors {
  return {
    ...finish.fixedSlotColors,
    primary: zones.body,
    secondary: zones.details,
    accent: zones.accent,
    eyes: zones.lights,
  };
}

/** Crea un material por ranura (uno compartido por todas las mallas de esa ranura). */
export function createSlotMaterials(
  finish: Finish,
  zones: ZoneColors = finish.defaultColors,
): Readonly<Record<ColorSlot, Material>> {
  const colors = resolveSlotColors(finish, zones);
  const entries = COLOR_SLOTS.map((slot) => [slot, finish.createMaterial(slot, colors[slot])] as const);
  return Object.fromEntries(entries) as Record<ColorSlot, Material>;
}

export type { ColorZone, Finish, FinishId, SlotColors, ZoneColors } from "./types";

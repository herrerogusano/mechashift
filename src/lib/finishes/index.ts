/**
 * Registro de acabados y resolución de colores por ranura.
 */

import { COMIC } from "./comic";
import { INDUSTRIAL } from "./industrial";
import { INFERNAL } from "./infernal";
import { JUGUETE } from "./juguete";
import { LOW_POLY_PLANO } from "./low-poly-plano";
import { METALICO_PULIDO } from "./metalico-pulido";
import { NEON } from "./neon";
import { FINISH_IDS, type ColorZone, type Finish, type FinishId, type MaterialSet, type SlotColors, type ZoneColors } from "./types";

export const FINISHES: Readonly<Record<FinishId, Finish>> = {
  "low-poly-plano": LOW_POLY_PLANO,
  "metalico-pulido": METALICO_PULIDO,
  comic: COMIC,
  neon: NEON,
  juguete: JUGUETE,
  industrial: INDUSTRIAL,
  infernal: INFERNAL,
};

export const DEFAULT_FINISH_ID: FinishId = "low-poly-plano";

export function getFinish(id: FinishId): Finish {
  return FINISHES[id];
}

export function isFinishId(value: unknown): value is FinishId {
  return typeof value === "string" && (FINISH_IDS as readonly string[]).includes(value);
}

/** Acabado de un parámetro de URL (`?finish=<id>`); un id desconocido o ausente cae en el acabado por defecto. */
export function parseFinishId(value: string | null | undefined): FinishId {
  return isFinishId(value) ? value : DEFAULT_FINISH_ID;
}

/** Siguiente acabado en el orden de `FINISH_IDS` (tecla A), volviendo al primero tras el último. */
export function nextFinishId(id: FinishId): FinishId {
  const index = FINISH_IDS.indexOf(id);
  return FINISH_IDS[(index + 1) % FINISH_IDS.length] ?? DEFAULT_FINISH_ID;
}

/**
 * Ranura del rig que pinta cada zona de color del usuario. La zona «luces u
 * ojos» pinta los ojos; los faros (`glow`), neumáticos y cristales los fija el
 * acabado (la tarea 3 hará que esa zona tiña también los faros).
 */
export const ZONE_SLOTS: Readonly<Record<ColorZone, "primary" | "secondary" | "accent" | "eyes">> = {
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

/** Crea los materiales de las siete ranuras (uno compartido por todas las mallas de cada ranura). */
export function createSlotMaterials(finish: Finish, zones: ZoneColors = finish.defaultColors): MaterialSet {
  return finish.createMaterials(resolveSlotColors(finish, zones));
}

export { FINISH_IDS } from "./types";
export type { ColorZone, Finish, FinishId, MaterialSet, SlotColors, ZoneColors } from "./types";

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
import {
  FINISH_IDS,
  type ColorZone,
  type Finish,
  type FinishId,
  type MaterialSet,
  type SlotColors,
  type ZoneColors,
  type ZoneSlot,
} from "./types";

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
 * Zona del usuario que tiñe cada ranura, salvo que el acabado diga otra cosa
 * (`Finish.slotZones`). La zona Luces tiñe los ojos del robot y los faros y
 * pilotos del vehículo (decisión del responsable del proyecto); neumáticos y
 * cristales los fija el acabado.
 */
export const DEFAULT_SLOT_ZONES: Readonly<Record<ZoneSlot, ColorZone>> = {
  primary: "body",
  secondary: "details",
  accent: "accent",
  glow: "lights",
  eyes: "lights",
};

/** Zona que tiñe cada ranura en un acabado. */
export function slotZones(finish: Finish): Readonly<Record<ZoneSlot, ColorZone>> {
  return { ...DEFAULT_SLOT_ZONES, ...finish.slotZones };
}

/** Color de cada ranura para un acabado y unas zonas de color. */
export function resolveSlotColors(finish: Finish, zones: ZoneColors = finish.defaultColors): SlotColors {
  const map = slotZones(finish);
  return {
    ...finish.fixedSlotColors,
    primary: zones[map.primary],
    secondary: zones[map.secondary],
    accent: zones[map.accent],
    glow: zones[map.glow],
    eyes: zones[map.eyes],
  };
}

/** Crea los materiales de las siete ranuras (uno compartido por todas las mallas de cada ranura). */
export function createSlotMaterials(finish: Finish, zones: ZoneColors = finish.defaultColors): MaterialSet {
  return finish.createMaterials(resolveSlotColors(finish, zones));
}

export { FINISH_IDS } from "./types";
export type { ColorZone, Finish, FinishId, MaterialSet, SlotColors, ZoneColors, ZoneSlot } from "./types";

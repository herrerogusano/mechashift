/**
 * Presentación del hangar (maqueta 05): 20 huecos numerados, contador
 * «NN / 20» y textos de cada tarjeta.
 */

import type { ZoneColors } from "@/lib/finishes/types";
import { parseHexColor } from "@/lib/ui/colors";
import type { VehicleId } from "@/lib/vehicles";

import { GARAGE_LIMIT, type GarageVehicle } from "./schema";

export type GarageSlot =
  | { readonly number: number; readonly kind: "filled"; readonly entry: GarageVehicle }
  /** Primer hueco libre: «Hueco libre · Guarda tu próximo vehículo». */
  | { readonly number: number; readonly kind: "next" }
  | { readonly number: number; readonly kind: "free" };

/** Los huecos del hangar en orden, con los vehículos (ya ordenados) en los primeros. */
export function buildSlots(entries: readonly GarageVehicle[], limit: number = GARAGE_LIMIT): GarageSlot[] {
  const slots: GarageSlot[] = [];
  for (let index = 0; index < limit; index += 1) {
    const number = index + 1;
    const entry = entries[index];
    if (entry) slots.push({ number, kind: "filled", entry });
    else slots.push({ number, kind: index === entries.length ? "next" : "free" });
  }
  return slots;
}

/** Número de hueco o recuento con dos cifras («06»). */
export function twoDigits(value: number): string {
  return String(Math.max(0, Math.trunc(value))).padStart(2, "0");
}

/** «Transformado 1 vez», «Transformado 12 veces». */
export function transformCountLabel(count: number): string {
  return `Transformado ${count} ${count === 1 ? "vez" : "veces"}`;
}

/** Orden por fecha de creación (y por id para desempatar), el de los huecos. */
export function sortByCreation(entries: readonly GarageVehicle[]): GarageVehicle[] {
  return [...entries].sort((a, b) => {
    const byDate = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (byDate !== 0 && Number.isFinite(byDate)) return byDate;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Combinación del taller: vehículo, acabado y colores. */
export interface Combination {
  readonly vehicle: VehicleId;
  readonly finish: string;
  readonly colors: ZoneColors;
}

function sameColor(a: string, b: string): boolean {
  const left = parseHexColor(a);
  return left !== null && left === parseHexColor(b);
}

/** `true` si la combinación del taller es la del vehículo guardado (colores sin distinguir mayúsculas). */
export function sameCombination(entry: Combination, current: Combination): boolean {
  return (
    entry.vehicle === current.vehicle &&
    entry.finish === current.finish &&
    sameColor(entry.colors.body, current.colors.body) &&
    sameColor(entry.colors.details, current.colors.details) &&
    sameColor(entry.colors.accent, current.colors.accent) &&
    sameColor(entry.colors.lights, current.colors.lights)
  );
}

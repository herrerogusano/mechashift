/**
 * Vehículos del selector y registro de sus rigs.
 *
 * Un vehículo está disponible cuando tiene un rig registrado en `RIGS`. Para
 * activar la moto, el camión o el caza basta con añadir aquí su rig (tarea de
 * los rigs); la interfaz y los atajos 1–4 ya los recorren.
 */

import { CAR_RIG } from "@/lib/rigs/car";
import type { Rig } from "@/lib/rigs/types";

export const VEHICLE_IDS = ["car", "bike", "truck", "jet"] as const;

export type VehicleId = (typeof VEHICLE_IDS)[number];

/** Nombre visible de cada vehículo, en el orden de los atajos 1–4. */
export const VEHICLE_NAMES: Readonly<Record<VehicleId, string>> = {
  car: "Coche",
  bike: "Moto",
  truck: "Camión",
  jet: "Caza",
};

/** Rigs registrados. Los vehículos sin rig aparecen desactivados («próximamente»). */
export const RIGS: Readonly<Partial<Record<VehicleId, Rig>>> = {
  car: CAR_RIG,
};

export const DEFAULT_VEHICLE_ID: VehicleId = "car";

export function isVehicleAvailable(id: VehicleId, rigs: Readonly<Partial<Record<VehicleId, Rig>>> = RIGS): boolean {
  return rigs[id] !== undefined;
}

/** Vehículo del atajo número `index + 1`, o `null` si no existe. */
export function vehicleAt(index: number): VehicleId | null {
  return VEHICLE_IDS[index] ?? null;
}

/** Rig de un vehículo disponible (el del vehículo por defecto si no lo está). */
export function rigFor(id: VehicleId, rigs: Readonly<Partial<Record<VehicleId, Rig>>> = RIGS): Rig {
  const rig = rigs[id] ?? rigs[DEFAULT_VEHICLE_ID];
  if (!rig) throw new Error("No hay rig registrado para el vehículo por defecto");
  return rig;
}

/** Texto accesible de un vehículo sin rig todavía. */
export const VEHICLE_SOON_LABEL = "Próximamente";

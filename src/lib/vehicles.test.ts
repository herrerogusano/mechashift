import { describe, expect, it } from "vitest";

import { BIKE_RIG } from "@/lib/rigs/bike";
import { CAR_RIG } from "@/lib/rigs/car";

import {
  DEFAULT_VEHICLE_ID,
  isVehicleAvailable,
  isVehicleId,
  parseVehicleId,
  rigFor,
  RIGS,
  VEHICLE_IDS,
  VEHICLE_NAMES,
  VEHICLE_PHRASES,
  vehicleAt,
} from "./vehicles";

describe("vehículos", () => {
  it("son coche, moto, camión y caza, en el orden de los atajos 1–4", () => {
    expect(VEHICLE_IDS).toEqual(["car", "bike", "truck", "jet"]);
    expect(VEHICLE_IDS.map((id) => VEHICLE_NAMES[id])).toEqual(["Coche", "Moto", "Camión", "Caza"]);
    expect([0, 1, 2, 3, 4].map(vehicleAt)).toEqual(["car", "bike", "truck", "jet", null]);
    expect(VEHICLE_PHRASES.bike).toBe("una moto");
  });

  it("el coche y la moto tienen rig y están disponibles; camión y caza todavía no", () => {
    expect(DEFAULT_VEHICLE_ID).toBe("car");
    expect(VEHICLE_IDS.filter((id) => isVehicleAvailable(id))).toEqual(["car", "bike"]);
    expect(rigFor("car")).toBe(CAR_RIG);
    expect(rigFor("bike")).toBe(BIKE_RIG);
    // Un vehículo sin rig cae en el coche.
    expect(rigFor("jet")).toBe(CAR_RIG);
    // Cada rig registrado lleva el id de su vehículo (los kits de los acabados se buscan por él).
    for (const [id, rig] of Object.entries(RIGS)) expect(rig?.id).toBe(id);
  });

  it("registrar un rig activa su vehículo sin tocar nada más", () => {
    const withTruck = { ...RIGS, truck: CAR_RIG };
    expect(isVehicleAvailable("truck", withTruck)).toBe(true);
    expect(rigFor("truck", withTruck)).toBe(CAR_RIG);
    expect(isVehicleAvailable("jet", withTruck)).toBe(false);
  });

  it("?vehicle= acepta los vehículos disponibles y cae en el coche con uno desconocido, vacío o sin rig", () => {
    expect(parseVehicleId("bike")).toBe("bike");
    expect(parseVehicleId("car")).toBe("car");
    for (const raw of [null, undefined, "", "BIKE", "moto", "bike ", "truck", "jet", "__proto__", "toString"]) {
      expect(parseVehicleId(raw), String(raw)).toBe(DEFAULT_VEHICLE_ID);
    }
    expect(isVehicleId("truck")).toBe(true);
    expect(isVehicleId("moto")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";

import { CAR_RIG } from "@/lib/rigs/car";

import {
  DEFAULT_VEHICLE_ID,
  isVehicleAvailable,
  rigFor,
  RIGS,
  VEHICLE_IDS,
  VEHICLE_NAMES,
  vehicleAt,
} from "./vehicles";

describe("vehículos", () => {
  it("son coche, moto, camión y caza, en el orden de los atajos 1–4", () => {
    expect(VEHICLE_IDS).toEqual(["car", "bike", "truck", "jet"]);
    expect(VEHICLE_IDS.map((id) => VEHICLE_NAMES[id])).toEqual(["Coche", "Moto", "Camión", "Caza"]);
    expect([0, 1, 2, 3, 4].map(vehicleAt)).toEqual(["car", "bike", "truck", "jet", null]);
  });

  it("de momento solo el coche tiene rig y está disponible", () => {
    expect(DEFAULT_VEHICLE_ID).toBe("car");
    expect(VEHICLE_IDS.filter((id) => isVehicleAvailable(id))).toEqual(["car"]);
    expect(rigFor("car")).toBe(CAR_RIG);
    // Un vehículo sin rig cae en el coche.
    expect(rigFor("jet")).toBe(CAR_RIG);
  });

  it("registrar un rig activa su vehículo sin tocar nada más", () => {
    const withBike = { ...RIGS, bike: CAR_RIG };
    expect(isVehicleAvailable("bike", withBike)).toBe(true);
    expect(rigFor("bike", withBike)).toBe(CAR_RIG);
    expect(isVehicleAvailable("truck", withBike)).toBe(false);
  });
});

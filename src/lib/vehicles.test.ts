import { describe, expect, it } from "vitest";

import { BIKE_RIG } from "@/lib/rigs/bike";
import { CAR_RIG } from "@/lib/rigs/car";
import { JET_RIG } from "@/lib/rigs/jet";
import { TRUCK_RIG } from "@/lib/rigs/truck";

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
    expect(VEHICLE_IDS.map((id) => VEHICLE_PHRASES[id])).toEqual(["un coche", "una moto", "un camión", "un caza"]);
  });

  it("los cuatro vehículos tienen rig y están disponibles", () => {
    expect(DEFAULT_VEHICLE_ID).toBe("car");
    expect(VEHICLE_IDS.filter((id) => isVehicleAvailable(id))).toEqual(["car", "bike", "truck", "jet"]);
    expect(rigFor("car")).toBe(CAR_RIG);
    expect(rigFor("bike")).toBe(BIKE_RIG);
    expect(rigFor("truck")).toBe(TRUCK_RIG);
    expect(rigFor("jet")).toBe(JET_RIG);
    // Cada rig registrado lleva el id de su vehículo (los kits de los acabados se buscan por él).
    for (const [id, rig] of Object.entries(RIGS)) expect(rig?.id).toBe(id);
  });

  it("un vehículo sin rig registrado no está disponible y cae en el coche; registrarlo lo activa", () => {
    const withoutJet = { car: CAR_RIG, bike: BIKE_RIG, truck: TRUCK_RIG };
    expect(isVehicleAvailable("jet", withoutJet)).toBe(false);
    expect(rigFor("jet", withoutJet)).toBe(CAR_RIG);
    expect(parseVehicleId("jet", withoutJet)).toBe(DEFAULT_VEHICLE_ID);
    const withJet = { ...withoutJet, jet: JET_RIG };
    expect(isVehicleAvailable("jet", withJet)).toBe(true);
    expect(rigFor("jet", withJet)).toBe(JET_RIG);
  });

  it("?vehicle= acepta los cuatro vehículos y cae en el coche con uno desconocido o vacío", () => {
    for (const id of VEHICLE_IDS) expect(parseVehicleId(id)).toBe(id);
    for (const raw of [null, undefined, "", "BIKE", "moto", "camión", "Truck", "jet ", "plane", "__proto__", "toString"]) {
      expect(parseVehicleId(raw), String(raw)).toBe(DEFAULT_VEHICLE_ID);
    }
    expect(isVehicleId("truck")).toBe(true);
    expect(isVehicleId("moto")).toBe(false);
  });
});

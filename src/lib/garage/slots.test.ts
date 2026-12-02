import { describe, expect, it } from "vitest";

import type { GarageVehicle } from "./schema";
import { buildSlots, sameCombination, sortByCreation, transformCountLabel, twoDigits } from "./slots";

const COLORS = { body: "#E4573D", details: "#1F2A44", accent: "#FFD166", lights: "#7AF0FF" } as const;

function entry(id: string, createdAt: string): GarageVehicle {
  return {
    id,
    name: `Vehículo ${id}`,
    vehicle: "car",
    finish: "infernal",
    colors: COLORS,
    transformCount: 0,
    createdAt,
    updatedAt: createdAt,
  };
}

describe("huecos del hangar", () => {
  it("vacío: 20 huecos numerados del 1 al 20, el primero «next» y el resto libres", () => {
    const slots = buildSlots([]);
    expect(slots).toHaveLength(20);
    expect(slots.map((slot) => slot.number)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(slots[0]?.kind).toBe("next");
    expect(slots.slice(1).every((slot) => slot.kind === "free")).toBe(true);
  });

  it("con 6 vehículos: 6 ocupados en orden, el 7 «next» y 13 libres", () => {
    const entries = Array.from({ length: 6 }, (_, i) => entry(`v${i}`, `2026-12-0${i + 1}T10:00:00Z`));
    const slots = buildSlots(entries);
    expect(slots.filter((slot) => slot.kind === "filled")).toHaveLength(6);
    expect(slots[5]).toMatchObject({ number: 6, kind: "filled", entry: { id: "v5" } });
    expect(slots[6]).toEqual({ number: 7, kind: "next" });
    expect(slots.filter((slot) => slot.kind === "free")).toHaveLength(13);
  });

  it("lleno: 20 ocupados y ningún hueco libre", () => {
    const entries = Array.from({ length: 20 }, (_, i) => entry(`v${i}`, `2026-12-02T10:00:${String(i).padStart(2, "0")}Z`));
    const slots = buildSlots(entries);
    expect(slots.every((slot) => slot.kind === "filled")).toBe(true);
  });

  it("dos cifras para el contador y los números de hueco", () => {
    expect(twoDigits(0)).toBe("00");
    expect(twoDigits(6)).toBe("06");
    expect(twoDigits(20)).toBe("20");
    expect(twoDigits(-3)).toBe("00");
  });

  it("«Transformado 1 vez» en singular y «veces» en plural", () => {
    expect(transformCountLabel(0)).toBe("Transformado 0 veces");
    expect(transformCountLabel(1)).toBe("Transformado 1 vez");
    expect(transformCountLabel(31)).toBe("Transformado 31 veces");
  });

  it("ordena por fecha de creación y, a igual fecha, por id", () => {
    const sorted = sortByCreation([
      entry("c", "2026-12-03T10:00:00Z"),
      entry("b", "2026-12-01T10:00:00Z"),
      entry("a", "2026-12-01T10:00:00Z"),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});

describe("misma combinación", () => {
  const saved = { vehicle: "car", finish: "infernal", colors: COLORS } as const;

  it("coincide con los colores en minúsculas", () => {
    expect(
      sameCombination(saved, {
        vehicle: "car",
        finish: "infernal",
        colors: { body: "#e4573d", details: "#1f2a44", accent: "#ffd166", lights: "#7af0ff" },
      }),
    ).toBe(true);
  });

  it("no coincide si cambia el vehículo, el acabado o cualquier color", () => {
    expect(sameCombination(saved, { ...saved, vehicle: "jet" })).toBe(false);
    expect(sameCombination(saved, { ...saved, finish: "neon" })).toBe(false);
    for (const zone of ["body", "details", "accent", "lights"] as const) {
      expect(sameCombination(saved, { ...saved, colors: { ...COLORS, [zone]: "#000000" } }), zone).toBe(false);
    }
  });

  it("un color inválido nunca coincide", () => {
    const broken = { ...saved, colors: { ...COLORS, body: "rojo" } };
    expect(sameCombination(broken, broken)).toBe(false);
  });
});

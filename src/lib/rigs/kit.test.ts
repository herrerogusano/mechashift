import { describe, expect, it } from "vitest";

import { LOW_POLY_PLANO } from "@/lib/finishes/low-poly-plano";

import { box } from "./builders";
import { CAR_RIG } from "./car";
import { applyKit } from "./kit";

describe("applyKit", () => {
  it("añade las mallas a la pieza central indicada sin tocar poses ni ventanas", () => {
    const extra = box(0.1, 0.2, 0.3, { offset: [0.2, 0, 0], slot: "accent" });
    const rig = applyKit(CAR_RIG, [{ partId: "hood", shapes: [extra] }]);
    const before = CAR_RIG.parts.find((p) => p.id === "hood");
    const after = rig.parts.find((p) => p.id === "hood");
    expect(after?.shapes).toHaveLength((before?.shapes.length ?? 0) + 1);
    expect(after?.shapes.at(-1)).toEqual(extra);
    expect(after?.vehicle).toEqual(before?.vehicle);
    expect(after?.robot).toEqual(before?.robot);
    expect(after?.window).toEqual(before?.window);
  });

  it("añade a las dos piezas laterales y refleja la izquierda", () => {
    const extra = box(0.1, 0.1, 0.1, { offset: [0.15, 0, 0.35], rotation: [0, 0.3, -1] });
    const rig = applyKit(CAR_RIG, [{ partId: "fender", shapes: [extra] }]);
    const right = rig.parts.find((p) => p.id === "fenderR")?.shapes.at(-1);
    const left = rig.parts.find((p) => p.id === "fenderL")?.shapes.at(-1);
    expect(right?.offset).toEqual([0.15, 0, 0.35]);
    expect(left?.offset).toEqual([-0.15, 0, 0.35]);
    expect(left?.rotation).toEqual([0, -0.3, 1]);
  });

  it("escala las mallas propias de una pareja lateral y desplaza su pose de vehículo (reflejada)", () => {
    const extra = box(0.1, 0.1, 0.1, { offset: [0.2, 0, 0] });
    const rig = applyKit(CAR_RIG, [
      { partId: "wheelF", scaleShapes: [2, 3, 4], vehicleOffset: [0.5, 0.1, 0] },
      { partId: "wheelF", shapes: [extra] },
    ]);
    for (const id of ["wheelFR", "wheelFL"] as const) {
      const before = CAR_RIG.parts.find((p) => p.id === id);
      const after = rig.parts.find((p) => p.id === id);
      if (!before || !after) throw new Error(`falta ${id}`);
      const side = id.endsWith("L") ? -1 : 1;
      expect(after.vehicle.position[0]).toBeCloseTo(before.vehicle.position[0] + 0.5 * side, 12);
      expect(after.vehicle.position[1]).toBeCloseTo(before.vehicle.position[1] + 0.1, 12);
      expect(after.robot).toEqual(before.robot);
      expect(after.window).toEqual(before.window);
      // Las mallas propias se escalan; la añadida por el kit, no.
      expect(after.shapes.slice(0, before.shapes.length).map((s) => s.scale)).toEqual(
        before.shapes.map(() => [2, 3, 4]),
      );
      expect(after.shapes.at(-1)?.scale).toBeUndefined();
    }
  });

  it("no modifica el rig de entrada", () => {
    const snapshot = JSON.stringify(CAR_RIG);
    applyKit(CAR_RIG, LOW_POLY_PLANO.kits.car ?? []);
    expect(JSON.stringify(CAR_RIG)).toBe(snapshot);
  });

  it("el kit low-poly solo apunta a piezas que existen en el rig del coche", () => {
    const baseIds = new Set(CAR_RIG.parts.flatMap((p) => [p.id, p.baseId]));
    for (const addition of LOW_POLY_PLANO.kits.car ?? []) {
      expect(baseIds.has(addition.partId), addition.partId).toBe(true);
    }
  });
});

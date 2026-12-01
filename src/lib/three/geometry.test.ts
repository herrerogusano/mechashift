import { BoxGeometry, CylinderGeometry, ExtrudeGeometry } from "three";
import { describe, expect, it } from "vitest";

import { LOW_POLY_PLANO } from "@/lib/finishes/low-poly-plano";
import { CAR_RIG } from "@/lib/rigs/car";
import { applyKit } from "@/lib/rigs/kit";

import { createPrimitiveGeometry, GeometryCache } from "./geometry";

describe("geometrías de las primitivas", () => {
  it("crea una geometría con vértices finitos para cada malla del coche con el kit low-poly", () => {
    const cache = new GeometryCache(LOW_POLY_PLANO.geometry);
    const rig = applyKit(CAR_RIG, LOW_POLY_PLANO.kits.car ?? []);
    for (const part of rig.parts) {
      for (const s of part.shapes) {
        const positions = cache.get(s.primitive).getAttribute("position");
        expect(positions.count, `${part.id}/${s.primitive.kind}`).toBeGreaterThan(0);
        for (let i = 0; i < positions.array.length; i += 1) {
          expect(Number.isFinite(positions.array[i])).toBe(true);
        }
      }
    }
    cache.dispose();
  });

  it("reutiliza la geometría de primitivas iguales", () => {
    const cache = new GeometryCache(LOW_POLY_PLANO.geometry);
    const a = cache.get({ kind: "cylinder", radius: 0.36, height: 0.26 });
    const b = cache.get({ kind: "cylinder", radius: 0.36, height: 0.26 });
    expect(a).toBe(b);
    expect(cache.size).toBe(1);
  });

  it("respeta los segmentos de cilindro del acabado (6 en low-poly)", () => {
    const g = createPrimitiveGeometry({ kind: "cylinder", radius: 1, height: 1 }, LOW_POLY_PLANO.geometry);
    expect(g).toBeInstanceOf(CylinderGeometry);
    if (g instanceof CylinderGeometry) expect(g.parameters.radialSegments).toBe(6);
  });

  it("bisela las cajas cuando el acabado tiene bisel", () => {
    const g = createPrimitiveGeometry({ kind: "box", width: 1, height: 1, depth: 1 }, LOW_POLY_PLANO.geometry);
    expect(g).toBeInstanceOf(ExtrudeGeometry);
    const flat = createPrimitiveGeometry(
      { kind: "box", width: 1, height: 1, depth: 1 },
      { ...LOW_POLY_PLANO.geometry, bevel: 0 },
    );
    expect(flat).toBeInstanceOf(BoxGeometry);
  });
});

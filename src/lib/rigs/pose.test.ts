import { describe, expect, it } from "vitest";

import { linear, power3InOut } from "@/lib/easing";

import { controlPoint, localProgress, poseAt } from "./pose";
import type { RigPart } from "./types";

const TOLERANCE = 1e-12;

function part(overrides: Partial<RigPart> = {}): RigPart {
  return {
    id: "pieza",
    baseId: "pieza",
    side: 0,
    slot: "primary",
    shapes: [],
    vehicle: { position: [1, 0, 2], rotation: [0, 0, 0], scale: 1 },
    robot: { position: [3, 4, 0], rotation: [Math.PI, 0, -1], scale: 2 },
    window: [0.2, 0.6],
    ...overrides,
  };
}

describe("localProgress", () => {
  it("es 0 antes de t0 y 1 después de t1", () => {
    expect(localProgress([0.2, 0.6], 0.1)).toBe(0);
    expect(localProgress([0.2, 0.6], 0.2)).toBe(0);
    expect(localProgress([0.2, 0.6], 0.6)).toBe(1);
    expect(localProgress([0.2, 0.6], 0.95)).toBe(1);
  });

  it("aplica la curva de frenado dentro de la ventana", () => {
    expect(localProgress([0.2, 0.6], 0.4, linear)).toBeCloseTo(0.5, 12);
    expect(localProgress([0.2, 0.6], 0.3, power3InOut)).toBeCloseTo(power3InOut(0.25), 12);
  });
});

describe("controlPoint", () => {
  it("con arc es el punto medio desplazado", () => {
    const c = controlPoint(part({ arc: [0, 1, -1] }));
    expect(c).toEqual([2, 3, 0]);
  });

  it("sin arc sale 0,45 hacia fuera en horizontal y sube 0,35", () => {
    const c = controlPoint(part({ vehicle: { position: [3, 0, 4], rotation: [0, 0, 0], scale: 1 }, robot: { position: [3, 2, 4], rotation: [0, 0, 0], scale: 1 } }));
    expect(c[0]).toBeCloseTo(3 + 0.45 * 0.6, 12);
    expect(c[1]).toBeCloseTo(1 + 0.35, 12);
    expect(c[2]).toBeCloseTo(4 + 0.45 * 0.8, 12);
  });

  it("sin arc y sobre el eje Y solo sube", () => {
    const c = controlPoint(part({ vehicle: { position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }, robot: { position: [0, 2, 0], rotation: [0, 0, 0], scale: 1 } }));
    expect(c).toEqual([0, 1.35, 0]);
  });
});

describe("poseAt", () => {
  it("devuelve la pose de vehículo en 0 y la de robot en 1", () => {
    const p = part();
    const start = poseAt(p, 0);
    const end = poseAt(p, 1);
    start.position.forEach((v, i) => expect(Math.abs(v - (p.vehicle.position[i] ?? NaN))).toBeLessThanOrEqual(TOLERANCE));
    end.position.forEach((v, i) => expect(Math.abs(v - (p.robot.position[i] ?? NaN))).toBeLessThanOrEqual(TOLERANCE));
    end.rotation.forEach((v, i) => expect(Math.abs(v - (p.robot.rotation[i] ?? NaN))).toBeLessThanOrEqual(TOLERANCE));
    expect(end.scale).toBeCloseTo(2, 12);
  });

  it("sigue la Bézier cuadrática por el punto de control en mitad de la ventana", () => {
    const p = part({ arc: [0, 2, 0] });
    const c = controlPoint(p);
    const mid = poseAt(p, 0.4, linear);
    // e = 0,5: 0,25·A + 0,5·C + 0,25·B
    expect(mid.position[1]).toBeCloseTo(0.25 * 0 + 0.5 * (c[1] ?? NaN) + 0.25 * 4, 12);
    expect(mid.rotation[0]).toBeCloseTo(Math.PI / 2, 12);
    expect(mid.scale).toBeCloseTo(1.5, 12);
  });

  it("es pura: el mismo progreso da la misma pose y no modifica la pieza", () => {
    const p = part();
    const snapshot = JSON.stringify(p);
    expect(poseAt(p, 0.37)).toEqual(poseAt(p, 0.37));
    expect(JSON.stringify(p)).toBe(snapshot);
  });

  it("satura el progreso fuera de [0, 1] y trata los valores no finitos como 0", () => {
    const p = part();
    expect(poseAt(p, -5)).toEqual(poseAt(p, 0));
    expect(poseAt(p, 7)).toEqual(poseAt(p, 1));
    expect(poseAt(p, Number.NaN)).toEqual(poseAt(p, 0));
  });
});

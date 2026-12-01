import { describe, expect, it } from "vitest";

import { PROBE_ANGULAR_SPEED, probeRotationAt, wrapAngle } from "./rotation";

const FULL_TURN = Math.PI * 2;

describe("wrapAngle", () => {
  it("deja intactos los ángulos que ya están en [0, 2π)", () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(1.25)).toBeCloseTo(1.25, 12);
  });

  it("normaliza ángulos mayores que una vuelta", () => {
    expect(wrapAngle(FULL_TURN + 0.5)).toBeCloseTo(0.5, 12);
    expect(wrapAngle(FULL_TURN * 3)).toBeCloseTo(0, 12);
  });

  it("normaliza ángulos negativos a valores positivos", () => {
    expect(wrapAngle(-0.5)).toBeCloseTo(FULL_TURN - 0.5, 12);
  });
});

describe("probeRotationAt", () => {
  it("parte de la rotación nula en t = 0", () => {
    expect(probeRotationAt(0)).toEqual({ x: 0, y: 0 });
  });

  it("aplica la velocidad angular de la sonda", () => {
    const rotation = probeRotationAt(2);
    expect(rotation.x).toBeCloseTo(2 * PROBE_ANGULAR_SPEED.x, 12);
    expect(rotation.y).toBeCloseTo(2 * PROBE_ANGULAR_SPEED.y, 12);
  });

  it("cambia con el tiempo, de modo que la animación es visible", () => {
    const a = probeRotationAt(0.5);
    const b = probeRotationAt(1);
    expect(b.y).not.toBeCloseTo(a.y, 3);
    expect(b.x).not.toBeCloseTo(a.x, 3);
  });

  it("es determinista: el mismo tiempo produce la misma rotación", () => {
    expect(probeRotationAt(12.345)).toEqual(probeRotationAt(12.345));
  });

  it("se mantiene en [0, 2π) en un barrido largo, sin NaN ni infinitos", () => {
    for (let step = 0; step <= 6000; step += 1) {
      const { x, y } = probeRotationAt(step * 0.1);
      for (const value of [x, y]) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(FULL_TURN);
      }
    }
  });

  it("trata tiempos negativos o no finitos como 0", () => {
    expect(probeRotationAt(-3)).toEqual({ x: 0, y: 0 });
    expect(probeRotationAt(Number.NaN)).toEqual({ x: 0, y: 0 });
    expect(probeRotationAt(Number.POSITIVE_INFINITY)).toEqual({ x: 0, y: 0 });
  });

  it("acepta velocidades propias", () => {
    expect(probeRotationAt(1, { x: 1, y: -1 })).toEqual({
      x: 1,
      y: wrapAngle(-1),
    });
  });
});

import { describe, expect, it } from "vitest";

import { parkMiller, type Vec3 } from "@/lib/math";

import { FIRE_HIDDEN_Y, FireSystem, type FireSources } from "./infernal-fire";

const DT = 1 / 60;

const SOURCES: FireSources = {
  wheels: [
    [0.86, 0.36, 1.3],
    [-0.86, 0.36, 1.3],
    [0.86, 0.36, -1.3],
    [-0.86, 0.36, -1.3],
  ],
  hands: [
    [1.12, 1.32, 0.06],
    [-1.12, 1.32, 0.06],
  ],
  head: [0, 4.3, 0.02],
  parts: [] as Vec3[],
};

function run(seed: number, frames: number, progress = 0, moving = false): FireSystem {
  const fire = new FireSystem(parkMiller(seed), 500, 60);
  for (let i = 0; i < frames; i += 1) fire.update(DT, i * DT, progress, moving, SOURCES);
  return fire;
}

describe("fuego del infernal", () => {
  it("es determinista con la misma semilla", () => {
    expect(Array.from(run(7, 90).positions)).toEqual(Array.from(run(7, 90).positions));
    expect(Array.from(run(7, 90).positions)).not.toEqual(Array.from(run(8, 90).positions));
  });

  it("arde en las ruedas como vehículo y además en manos y cabeza como robot", () => {
    const vehicle = run(1, 30, 0);
    const robot = run(1, 30, 1);
    expect(vehicle.aliveCount()).toBeGreaterThan(0);
    expect(robot.aliveCount()).toBeGreaterThan(vehicle.aliveCount());
  });

  it("las llamas suben, mueren y se esconden; sin NaN", () => {
    const fire = run(3, 240, 1);
    for (const value of fire.positions) expect(Number.isFinite(value)).toBe(true);
    let hidden = 0;
    for (let j = 0; j < fire.capacity; j += 1) {
      if ((fire.life[j] ?? 0) <= 0 && fire.positions[j * 3 + 1] === FIRE_HIDDEN_Y) hidden += 1;
    }
    expect(hidden).toBeGreaterThan(0);
  });

  it("el anillo de llamas al encajar emite 40 puntos por llamas por punto", () => {
    const fire = new FireSystem(parkMiller(5), 1000, 60);
    fire.burst(6);
    expect(fire.aliveCount()).toBe(240);
  });

  it("no emite más de cuatro pasos por fotograma tras un parón", () => {
    const fire = new FireSystem(parkMiller(9), 2200, 60);
    fire.update(1, 0, 0, false, { ...SOURCES, hands: [], head: null });
    // 4 pasos × 4 ruedas × 2 llamas, más alguna brasa.
    expect(fire.aliveCount()).toBeLessThanOrEqual(4 * (4 * 2 + 1));
  });
});

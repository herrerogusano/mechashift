import { describe, expect, it } from "vitest";

import { parkMiller } from "@/lib/math";

import { HIDDEN_Y, SparkSystem } from "./sparks";

describe("SparkSystem", () => {
  it("empieza con todas las chispas escondidas", () => {
    const sparks = new SparkSystem(parkMiller(1), 4);
    for (let j = 0; j < 4; j += 1) expect(sparks.positions[j * 3 + 1]).toBe(HIDDEN_Y);
    expect(sparks.update(0.016)).toBe(false);
  });

  it("es reproducible con la misma semilla", () => {
    const a = new SparkSystem(parkMiller(42), 16);
    const b = new SparkSystem(parkMiller(42), 16);
    a.emit([0, 3, 0], 10, 3.2);
    b.emit([0, 3, 0], 10, 3.2);
    for (let i = 0; i < 20; i += 1) {
      a.update(0.016);
      b.update(0.016);
    }
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
  });

  it("las chispas no atraviesan el suelo y se apagan al acabar su vida", () => {
    const sparks = new SparkSystem(parkMiller(3), 8);
    sparks.emit([1, 0.5, 0], 8, 4);
    let alive = true;
    let steps = 0;
    while (alive && steps < 200) {
      alive = sparks.update(0.02);
      for (let j = 0; j < 8; j += 1) {
        const y = sparks.positions[j * 3 + 1] ?? NaN;
        // El búfer es Float32: el suelo (0,02) se guarda como Math.fround(0,02).
        expect(y === HIDDEN_Y || y >= Math.fround(0.02)).toBe(true);
      }
      steps += 1;
    }
    expect(alive).toBe(false);
  });
});

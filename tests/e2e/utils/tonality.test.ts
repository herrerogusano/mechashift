import { describe, expect, it } from "vitest";

import { peakConcentration } from "./tonality";

const RATE = 48_000;

function signal(seconds: number, sample: (t: number, i: number) => number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i += 1) out[i] = sample(i / RATE, i);
  return out;
}

/** Ruido con semilla (para que la prueba sea repetible). */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647 - 0.5;
  };
}

describe("concentración de la energía de los medios en sus 5 picos", () => {
  it("una nota de 440 Hz con su caída la concentra casi entera", () => {
    const note = signal(0.5, (t) => Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t / 0.4));
    expect(peakConcentration(note, RATE, 0)).toBeGreaterThan(0.9);
  });

  it("una lámina con cinco parciales también", () => {
    const bar = signal(0.5, (t) => [523, 1442, 2830, 3100, 3600].reduce((sum, f, i) => sum + Math.sin(2 * Math.PI * f * t) / (i + 1), 0) * Math.exp(-t / 0.3));
    expect(peakConcentration(bar, RATE, 0)).toBeGreaterThan(0.85);
  });

  it("un golpe de ruido corto la reparte", () => {
    const random = noise(42);
    const hit = signal(0.5, (t) => random() * Math.exp(-t / 0.05));
    // Hasta el ruido blanco concentra algo: los picos se eligen entre sus fluctuaciones.
    expect(peakConcentration(hit, RATE, 0)).toBeLessThan(0.25);
  });

  it("silencio: 0", () => {
    expect(peakConcentration(new Float32Array(RATE), RATE, 0)).toBe(0);
  });
});

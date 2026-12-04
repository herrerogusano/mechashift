import { describe, expect, it } from "vitest";

import { textRandom } from "./math";

/** Primer valor de la secuencia de cada texto. */
function firsts(texts: readonly string[]): number[] {
  return texts.map((text) => textRandom(text)());
}

/** Autocorrelación normalizada con desfase 1. */
function lag1(values: readonly number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i += 1) {
    const d = (values[i] ?? 0) - mean;
    den += d * d;
    if (i > 0) num += d * ((values[i - 1] ?? 0) - mean);
  }
  return num / den;
}

describe("generador con semilla de texto", () => {
  it("es determinista y da valores en (0, 1)", () => {
    expect(textRandom("clank-1")()).toBe(textRandom("clank-1")());
    for (const value of firsts(Array.from({ length: 200 }, (_, i) => `micro-1-${i}`))) {
      expect(value).toBeGreaterThan(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("ids consecutivos no forman una rampa: las diferencias no se repiten y la autocorrelación es baja", () => {
    for (const prefix of ["clank-", "settle-", "micro-1-", "pitch:clank-", "3:clank-"]) {
      const values = firsts(Array.from({ length: 200 }, (_, i) => `${prefix}${i + 1}`));
      // Con un hash sin mezclar, `clank-1`…`clank-8` bajaban 0,275 exactos (diferencias iguales).
      const steps = values.slice(1, 9).map((v, i) => Math.round((v - (values[i] ?? 0)) * 1e6));
      expect(new Set(steps).size, `${prefix}: diferencias distintas`).toBe(steps.length);
      expect(Math.abs(lag1(values)), `${prefix}: autocorrelación`).toBeLessThan(0.2);
    }
  });

  it("se reparte por todo el intervalo: ninguna décima recibe más del doble de lo esperado", () => {
    const values = firsts(Array.from({ length: 1000 }, (_, i) => `micro-${i % 7}-${i}`));
    const bins = new Array<number>(10).fill(0);
    for (const v of values) bins[Math.min(9, Math.floor(v * 10))] = (bins[Math.min(9, Math.floor(v * 10))] ?? 0) + 1;
    for (const count of bins) expect(count).toBeLessThan(200);
  });
});

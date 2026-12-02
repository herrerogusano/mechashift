import gsap from "gsap";
import { describe, expect, it } from "vitest";

import {
  backInOut,
  backOut,
  elasticOut,
  expoInOut,
  linear,
  power2InOut,
  power3InOut,
  power4In,
  power4InOut,
  type EasingFn,
} from "./easing";

const STEP = 0.01;
/** Diferencia máxima admitida frente a GSAP. */
const TOLERANCE = 1e-9;

function samples(): number[] {
  return Array.from({ length: Math.round(1 / STEP) + 1 }, (_, i) => i * STEP);
}

/** Curvas que coinciden con las de GSAP instalado (fórmulas sin cambios desde la 3.12.5). */
const AGAINST_GSAP: readonly (readonly [string, EasingFn])[] = [
  ["none", linear],
  ["power2.inOut", power2InOut],
  ["power3.inOut", power3InOut],
  ["power4.inOut", power4InOut],
  ["power4.in", power4In],
  ["back.out(1.7)", backOut(1.7)],
  ["back.inOut(1.3)", backInOut(1.3)],
  ["back.inOut(2.6)", backInOut(2.6)],
  ["elastic.out(1, 0.6)", elasticOut(1, 0.6)],
  ["elastic.out(1.4, 0.3)", elasticOut(1.4, 0.3)],
  ["elastic.out(0.5, 0.4)", elasticOut(0.5, 0.4)],
];

describe("curvas de frenado", () => {
  it.each(AGAINST_GSAP)("%s coincide con GSAP en todo el recorrido", (name, ease) => {
    const reference = gsap.parseEase(name);
    for (const t of samples()) {
      expect(Math.abs(ease(t) - reference(t)), `${name} t=${t}`).toBeLessThanOrEqual(TOLERANCE);
    }
  });

  it("expo.inOut sigue la fórmula de GSAP 3.12.5 (la de las referencias)", () => {
    expect(expoInOut(0)).toBe(0);
    expect(expoInOut(1)).toBe(1);
    expect(expoInOut(0.5)).toBeCloseTo(0.5, 12);
    expect(expoInOut(0.25)).toBeCloseTo(Math.pow(2, 10 * (0.5 - 1)) / 2, 12);
    expect(expoInOut(0.75)).toBeCloseTo(1 - Math.pow(2, 10 * (0.5 - 1)) / 2, 12);
  });

  it.each(AGAINST_GSAP.map(([name, ease]) => [name, ease] as const).concat([["expo.inOut", expoInOut]]))(
    "%s empieza en 0, termina en 1 y no da NaN",
    (_, ease) => {
      expect(ease(0)).toBeCloseTo(0, 12);
      expect(ease(1)).toBe(1);
      for (const t of samples()) expect(Number.isFinite(ease(t))).toBe(true);
    },
  );

  it("back y elastic se pasan del destino a mitad de camino; power y expo no", () => {
    const range = (ease: EasingFn) => {
      const values = samples().map(ease);
      return { min: Math.min(...values), max: Math.max(...values) };
    };
    expect(range(backInOut(2.6)).min).toBeLessThan(0);
    expect(range(backInOut(2.6)).max).toBeGreaterThan(1);
    expect(range(elasticOut(1, 0.6)).max).toBeGreaterThan(1);
    for (const ease of [power2InOut, power3InOut, power4InOut, power4In, expoInOut]) {
      expect(range(ease).min).toBeGreaterThanOrEqual(0);
      expect(range(ease).max).toBeLessThanOrEqual(1);
    }
  });
});

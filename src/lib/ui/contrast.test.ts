import { describe, expect, it } from "vitest";

import { FINISH_IDS, getFinish, type FinishId } from "@/lib/finishes";

import {
  AA_CONTRAST,
  accentTextOnGlass,
  contrastRatio,
  hexToRgb,
  INK_DARK,
  INK_LIGHT,
  mutedTextOnGlass,
  readableTextOn,
  relativeLuminance,
  rgbToHex,
  worstContrastOnGlass,
} from "./contrast";

/** Acentos de los botones de acabado de la maqueta 02 (`--a` y `--b`). */
const MOCKUP_02_ACCENTS: Readonly<Record<FinishId, readonly [string, string]>> = {
  "low-poly-plano": ["#e4573d", "#ffd166"],
  "metalico-pulido": ["#0f3fbf", "#c9cfd8"],
  comic: ["#ffd23f", "#ff3b5c"],
  neon: ["#19f0ff", "#ff3df2"],
  juguete: ["#ff4757", "#2f6fed"],
  industrial: ["#c8781e", "#3b3e42"],
  infernal: ["#ff5a1a", "#2a1d18"],
};

describe("contraste WCAG", () => {
  it("calcula la luminancia y la razón de contraste de los extremos", () => {
    expect(relativeLuminance([0, 0, 0])).toBe(0);
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 12);
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 10);
    expect(contrastRatio([10, 20, 30], [10, 20, 30])).toBe(1);
  });

  it("coincide con valores conocidos (#767676 sobre blanco ≈ 4,54)", () => {
    expect(contrastRatio(hexToRgb("#767676"), hexToRgb("#FFFFFF"))).toBeCloseTo(4.54, 2);
  });

  it("convierte entre hexadecimal y RGB en mayúsculas o minúsculas", () => {
    expect(hexToRgb("#ff8000")).toEqual([255, 128, 0]);
    expect(hexToRgb("FF8000")).toEqual([255, 128, 0]);
    expect(rgbToHex([255, 128, 0])).toBe("#FF8000");
    expect(() => hexToRgb("#FFF")).toThrow();
  });
});

describe.each(FINISH_IDS)("acento de la interfaz con el acabado %s", (id) => {
  const accent = getFinish(id).ui.accent;

  it("es el de la maqueta 02 (y su segundo color, el del botón)", () => {
    expect([accent.toLowerCase(), getFinish(id).ui.swatch.toLowerCase()]).toEqual([...MOCKUP_02_ACCENTS[id]]);
  });

  it("el texto sobre el acento (botón Transformar) cumple AA", () => {
    const ink = readableTextOn(accent);
    expect([INK_DARK, INK_LIGHT]).toContain(ink);
    expect(contrastRatio(hexToRgb(ink), hexToRgb(accent))).toBeGreaterThanOrEqual(AA_CONTRAST);
  });

  it("el acento como texto sobre el cristal cumple AA con cualquier fondo de la escena", () => {
    const text = accentTextOnGlass(accent);
    expect(worstContrastOnGlass(hexToRgb(text))).toBeGreaterThanOrEqual(AA_CONTRAST);
  });
});

describe("texto sobre el cristal neutro", () => {
  it("el texto principal y el secundario cumplen AA aunque la escena detrás sea blanca o negra", () => {
    expect(worstContrastOnGlass(hexToRgb("#F3F5F8"))).toBeGreaterThanOrEqual(AA_CONTRAST);
    expect(worstContrastOnGlass(mutedTextOnGlass())).toBeGreaterThanOrEqual(AA_CONTRAST);
  });

  it("el acento que ya se lee sobre el cristal no se cambia; el que no, se aclara", () => {
    expect(accentTextOnGlass("#FFD23F")).toBe("#FFD23F");
    const blue = accentTextOnGlass("#0F3FBF");
    expect(blue).not.toBe("#0F3FBF");
    expect(relativeLuminance(hexToRgb(blue))).toBeGreaterThan(relativeLuminance(hexToRgb("#0F3FBF")));
  });
});

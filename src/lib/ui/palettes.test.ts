import { describe, expect, it } from "vitest";

import { COLOR_ZONES, parseHexColor } from "./colors";
import { PALETTES, paletteLabel } from "./palettes";

/** Paletas de la maqueta 02 (`.pal`: `--c1` a `--c4`), copiadas tal cual del HTML. */
const MOCKUP_02 = [
  ["Atardecer", "#e4573d", "#33414f", "#ffd166", "#7af0ff"],
  ["Medianoche", "#1b2a4a", "#0d1222", "#9fb4ff", "#ffffff"],
  ["Bosque", "#2f6b3f", "#1d2a22", "#d9b36a", "#c6ff7a"],
  ["Polar", "#eef3f7", "#7d8a96", "#2b6cff", "#7ad7ff"],
  ["Lava", "#2a1d18", "#141012", "#ff6a1a", "#ff3a0a"],
  ["Pista", "#ffd23f", "#14121f", "#ff3b5c", "#ffffff"],
  ["Arena", "#d8b98a", "#6b5a44", "#2f2a24", "#ffe6a0"],
  ["Ciber", "#0b0e16", "#3b4cff", "#ff3df2", "#19f0ff"],
] as const;

describe("paletas rápidas", () => {
  it("son ocho, con nombres e ids únicos", () => {
    expect(PALETTES).toHaveLength(8);
    expect(new Set(PALETTES.map((p) => p.name)).size).toBe(8);
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(8);
  });

  it("cada una tiene cuatro colores hexadecimales válidos y normalizados", () => {
    for (const palette of PALETTES) {
      for (const zone of COLOR_ZONES) {
        expect(parseHexColor(palette.colors[zone]), `${palette.name} ${zone}`).toBe(palette.colors[zone]);
      }
    }
  });

  it("coinciden con las de la maqueta 02, en su orden", () => {
    expect(
      PALETTES.map((p) => [p.name, ...COLOR_ZONES.map((zone) => p.colors[zone].toLowerCase())]),
    ).toEqual(MOCKUP_02.map((row) => [...row]));
  });

  it("el nombre accesible de cada botón es «Paleta <nombre>»", () => {
    expect(PALETTES.map(paletteLabel)).toEqual(MOCKUP_02.map(([name]) => `Paleta ${name}`));
  });
});

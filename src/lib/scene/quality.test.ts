import { describe, expect, it } from "vitest";

import { MAX_PIXEL_RATIO_DESKTOP, MAX_PIXEL_RATIO_MOBILE, renderPixelRatio } from "./quality";

describe("renderPixelRatio", () => {
  it("limita la densidad en escritorio", () => {
    expect(renderPixelRatio({ devicePixelRatio: 3, width: 1920, height: 1080, coarsePointer: false })).toBe(
      MAX_PIXEL_RATIO_DESKTOP,
    );
    expect(renderPixelRatio({ devicePixelRatio: 1, width: 1280, height: 720, coarsePointer: false })).toBe(1);
  });

  it("limita más en móvil (pantalla pequeña o puntero táctil)", () => {
    expect(renderPixelRatio({ devicePixelRatio: 2.625, width: 412, height: 915, coarsePointer: true })).toBe(
      MAX_PIXEL_RATIO_MOBILE,
    );
    expect(renderPixelRatio({ devicePixelRatio: 2, width: 1366, height: 1024, coarsePointer: true })).toBe(
      MAX_PIXEL_RATIO_MOBILE,
    );
  });

  it("usa 1 si el valor no es válido", () => {
    expect(renderPixelRatio({ devicePixelRatio: Number.NaN, width: 800, height: 800, coarsePointer: false })).toBe(1);
    expect(renderPixelRatio({ devicePixelRatio: 0, width: 800, height: 800, coarsePointer: false })).toBe(1);
  });
});

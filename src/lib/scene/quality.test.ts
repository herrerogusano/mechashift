import { describe, expect, it } from "vitest";

import {
  LOW_QUALITY_SHORT_SIDE,
  MAX_PIXEL_RATIO_DESKTOP,
  MAX_PIXEL_RATIO_MOBILE,
  QUALITY_SETTINGS,
  qualityLevel,
  renderPixelRatio,
  scaledCount,
} from "./quality";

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

describe("qualityLevel", () => {
  it("mantiene la calidad alta en escritorio, también en una ventana de 1280 × 720", () => {
    expect(qualityLevel({ devicePixelRatio: 1, width: 1280, height: 720, coarsePointer: false })).toBe("high");
    expect(qualityLevel({ devicePixelRatio: 2, width: 1920, height: 1080, coarsePointer: false })).toBe("high");
    expect(qualityLevel({ devicePixelRatio: 1, width: 800, height: LOW_QUALITY_SHORT_SIDE, coarsePointer: false })).toBe(
      "high",
    );
  });

  it("reduce los efectos en pantallas táctiles o muy pequeñas", () => {
    expect(qualityLevel({ devicePixelRatio: 2.625, width: 412, height: 915, coarsePointer: true })).toBe("low");
    expect(qualityLevel({ devicePixelRatio: 2, width: 1366, height: 1024, coarsePointer: true })).toBe("low");
    expect(qualityLevel({ devicePixelRatio: 1, width: 915, height: 412, coarsePointer: false })).toBe("low");
  });

  it("con calidad baja: resplandor a media resolución, la mitad de partículas y sombras de 1024", () => {
    expect(QUALITY_SETTINGS.low.bloomResolutionScale).toBe(0.5);
    expect(QUALITY_SETTINGS.low.maxShadowMapSize).toBe(1024);
    expect(scaledCount(2200, "low")).toBe(1100);
    expect(scaledCount(2200, "high")).toBe(2200);
    expect(scaledCount(1, "low")).toBe(1);
  });
});

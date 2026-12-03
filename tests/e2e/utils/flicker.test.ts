import { deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { FLASH_DELTA, largeTransitions, luminanceMap, maxInWindow, measureFlicker } from "./flicker";
import type { RgbaImage } from "./pixels";
import { decodePng } from "./png";

function solid(width: number, height: number, gray: number): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) data.set([gray, gray, gray, 255], p * 4);
  return { width, height, data };
}

describe("cambios grandes de luminancia (WCAG 2.3.1)", () => {
  it("un destello que sube y baja son dos cambios; las variaciones pequeñas no cuentan", () => {
    expect(largeTransitions([0, 0.05, 0.02, 0.06, 0.03])).toEqual([]);
    expect(largeTransitions([0.02, 0.02, 0.6, 0.55, 0.3, 0.1, 0.02])).toEqual([2, 4]);
  });

  it("una subida lenta cuenta una vez, cuando acumula el umbral", () => {
    expect(largeTransitions([0, 0.04, 0.08, 0.12, 0.16, 0.2])).toEqual([3]);
  });

  it("no cuenta cambios entre imágenes claras (la oscura por encima de 0,8)", () => {
    expect(largeTransitions([0.85, 1, 0.85, 1, 0.85])).toEqual([]);
  });

  it("un parpadeo de 5 Hz muestreado a 30 por segundo da 10 cambios en el peor segundo", () => {
    const series = Array.from({ length: 60 }, (_, i) => (Math.floor(i / 3) % 2 === 0 ? 0.05 : 0.05 + 2 * FLASH_DELTA));
    expect(maxInWindow(largeTransitions(series), 30)).toBe(10);
  });

  it("cuenta el máximo dentro de cualquier ventana", () => {
    expect(maxInWindow([0, 5, 10, 40, 41, 42, 43], 30)).toBe(4);
    expect(maxInWindow([], 30)).toBe(0);
  });
});

describe("medida de una secuencia de capturas", () => {
  it("la luminancia relativa va de 0 (negro) a 1 (blanco)", () => {
    expect(luminanceMap(solid(1, 1, 0))[0]).toBe(0);
    expect(luminanceMap(solid(1, 1, 255))[0]).toBeCloseTo(1, 9);
    expect(luminanceMap(solid(1, 1, 128))[0]).toBeCloseTo(0.2158, 3);
  });

  it("una pantalla que parpadea entera a 6 Hz da cambios por encima de 3/s en la pantalla y en las zonas", () => {
    const frames = Array.from({ length: 31 }, (_, i) => solid(24, 24, Math.floor(i / 2.5) % 2 === 0 ? 10 : 200));
    const report = measureFlicker(frames, 30);
    expect(report.fullScreenPerSecond).toBeGreaterThan(3);
    expect(report.zonePerSecond).toBeGreaterThan(3);
    expect(report.flickerArea).toBe(1);
  });

  it("una pantalla quieta no tiene cambios ni variación", () => {
    const report = measureFlicker(Array.from({ length: 10 }, () => solid(16, 16, 40)), 30);
    expect(report).toMatchObject({ fullScreenPerSecond: 0, zonePerSecond: 0, flickerArea: 0, meanVariationPerSecond: 0, maxFrameStep: 0 });
  });
});

/** PNG con un solo bloque IDAT a partir de filas ya filtradas. */
function png(width: number, height: number, colorType: 2 | 6, filtered: number[]): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "ascii");
    Buffer.from(data).copy(out, 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, colorType, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from(filtered))),
    chunk("IEND", new Uint8Array()),
  ]);
}

describe("decodificador PNG de las capturas", () => {
  it("deshace los filtros Sub, Up, Average y Paeth y pasa RGB a RGBA", () => {
    // 2 × 4 píxeles RGB; fila 0 sin filtro y las demás con Sub, Up, Average y Paeth.
    const rows = [
      [0, 10, 20, 30, 40, 50, 60],
      [1, 5, 5, 5, 1, 1, 1],
      [2, 1, 1, 1, 2, 2, 2],
      [3, 3, 3, 3, 4, 4, 4],
      [4, 0, 0, 0, 0, 0, 0],
    ];
    const image = decodePng(png(2, 5, 2, rows.flat()));
    expect(image.width).toBe(2);
    expect(image.height).toBe(5);
    const px = (x: number, y: number) => Array.from(image.data.subarray((y * 2 + x) * 4, (y * 2 + x) * 4 + 4));
    expect(px(0, 0)).toEqual([10, 20, 30, 255]);
    expect(px(1, 0)).toEqual([40, 50, 60, 255]);
    expect(px(0, 1)).toEqual([5, 5, 5, 255]);
    expect(px(1, 1)).toEqual([6, 6, 6, 255]);
    expect(px(0, 2)).toEqual([6, 6, 6, 255]);
    expect(px(1, 2)).toEqual([8, 8, 8, 255]);
    // Average: (izquierda + arriba) / 2 por defecto.
    expect(px(0, 3)).toEqual([6, 6, 6, 255]);
    expect(px(1, 3)).toEqual([4 + 7, 4 + 7, 4 + 7, 255]);
    // Paeth con cero: copia el predictor elegido (arriba en la primera columna).
    expect(px(0, 4)).toEqual([6, 6, 6, 255]);
    expect(px(1, 4)).toEqual([11, 11, 11, 255]);
  });

  it("rechaza lo que no es un PNG", () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow("No es un PNG");
  });
});

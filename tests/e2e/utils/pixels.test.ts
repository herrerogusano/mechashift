import { describe, expect, it } from "vitest";

import { diffRatio, nonUniformRatio, type RgbaImage } from "./pixels";

function solid(width: number, height: number, rgba: readonly [number, number, number, number]): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p += 1) {
    data.set(rgba, p * 4);
  }
  return { width, height, data };
}

function withPixel(
  image: RgbaImage,
  index: number,
  rgba: readonly [number, number, number, number],
): RgbaImage {
  const data = new Uint8Array(image.data);
  data.set(rgba, index * 4);
  return { ...image, data };
}

describe("nonUniformRatio", () => {
  it("es 0 en un lienzo de un solo color", () => {
    expect(nonUniformRatio(solid(4, 4, [16, 20, 28, 255]))).toBe(0);
  });

  it("es 0 en un lienzo transparente sin borrar", () => {
    expect(nonUniformRatio(solid(3, 2, [0, 0, 0, 0]))).toBe(0);
  });

  it("cuenta los píxeles que se alejan del primero", () => {
    const image = withPixel(solid(2, 2, [0, 0, 0, 255]), 3, [255, 122, 26, 255]);
    expect(nonUniformRatio(image)).toBe(0.25);
  });

  it("ignora diferencias dentro de la tolerancia", () => {
    const image = withPixel(solid(2, 2, [100, 100, 100, 255]), 1, [104, 96, 100, 255]);
    expect(nonUniformRatio(image, 8)).toBe(0);
    expect(nonUniformRatio(image, 2)).toBe(0.25);
  });

  it("rechaza imágenes vacías o con datos incoherentes", () => {
    expect(() => nonUniformRatio({ width: 0, height: 0, data: new Uint8Array() })).toThrow();
    expect(() => nonUniformRatio({ width: 2, height: 2, data: new Uint8Array(15) })).toThrow();
  });
});

describe("diffRatio", () => {
  it("es 0 entre dos capturas idénticas", () => {
    const a = solid(5, 5, [58, 65, 82, 255]);
    expect(diffRatio(a, solid(5, 5, [58, 65, 82, 255]))).toBe(0);
  });

  it("es 1 cuando cambian todos los píxeles", () => {
    expect(diffRatio(solid(2, 3, [0, 0, 0, 255]), solid(2, 3, [255, 255, 255, 255]))).toBe(1);
  });

  it("mide la proporción de píxeles distintos", () => {
    const a = solid(2, 2, [10, 10, 10, 255]);
    const b = withPixel(withPixel(a, 0, [200, 10, 10, 255]), 2, [10, 10, 10, 0]);
    expect(diffRatio(a, b)).toBe(0.5);
  });

  it("rechaza capturas de distinto tamaño", () => {
    expect(() => diffRatio(solid(2, 2, [0, 0, 0, 255]), solid(2, 3, [0, 0, 0, 255]))).toThrow(
      /mismo tamaño/,
    );
  });
});

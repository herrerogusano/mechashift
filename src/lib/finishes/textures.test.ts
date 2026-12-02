import { DataTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";

import { boxBlur, hexColor, PixelCanvas, rgba } from "./raster";
import {
  concreteTexturePixels,
  CONCRETE_TEXTURE_SIZE,
  CRACKS_SEED_BODY,
  CRACKS_SEED_FLOOR,
  CRACKS_TEXTURE_SIZE,
  cracksTexturePixels,
  createPixelTexture,
  plateTexturePixels,
  PLATE_TEXTURE_SIZE,
  type TexturePixels,
} from "./textures";

function pixel(p: TexturePixels, x: number, y: number): [number, number, number, number] {
  const i = (y * p.width + x) * 4;
  return [p.data[i] ?? -1, p.data[i + 1] ?? -1, p.data[i + 2] ?? -1, p.data[i + 3] ?? -1];
}

/** Proporción de píxeles que cumplen `test`. */
function share(p: TexturePixels, test: (rgba: [number, number, number, number]) => boolean): number {
  let hits = 0;
  for (let y = 0; y < p.height; y += 1) for (let x = 0; x < p.width; x += 1) if (test(pixel(p, x, y))) hits += 1;
  return hits / (p.width * p.height);
}

describe("rasterizador", () => {
  it("hexColor lee mayúsculas y minúsculas y rechaza colores no válidos", () => {
    expect(hexColor("#FfA0c8")).toEqual({ r: 255, g: 160, b: 200, a: 1 });
    expect(hexColor("#000000", 0.5).a).toBe(0.5);
    for (const bad of ["fff", "#fff", "#12345g", "#1234567", ""]) expect(() => hexColor(bad)).toThrow();
  });

  it("rechaza tamaños no válidos", () => {
    for (const [w, h] of [[0, 4], [4, -1], [2.5, 2]] as const) expect(() => new PixelCanvas(w, h)).toThrow();
  });

  it("fillRect cubre parcialmente los píxeles del borde y mezcla con source-over", () => {
    const g = new PixelCanvas(4, 1);
    g.fillRect(0, 0, 4, 1, hexColor("#000000"));
    g.fillRect(1.5, 0, 1, 1, hexColor("#ffffff"));
    const data = g.toRgba8();
    expect(data[4]).toBe(128);
    expect(data[8]).toBe(128);
    expect(data[0]).toBe(0);
    expect(data[3]).toBe(255);
  });

  it("un trazo cubre su grosor y deja intacto lo que está lejos", () => {
    const g = new PixelCanvas(20, 20);
    g.fillRect(0, 0, 20, 20, hexColor("#000000"));
    g.strokePath([[{ x: 2, y: 10 }, { x: 18, y: 10 }]], 2, hexColor("#ffffff"));
    const data = g.toRgba8();
    const at = (x: number, y: number) => data[(y * 20 + x) * 4] ?? -1;
    expect(at(10, 9)).toBe(255);
    expect(at(10, 10)).toBe(255);
    expect(at(10, 2)).toBe(0);
  });

  it("los tramos de un mismo trazo no acumulan opacidad", () => {
    const g = new PixelCanvas(10, 10);
    g.strokePath(
      [
        [
          { x: 1, y: 5 },
          { x: 5, y: 5 },
          { x: 9, y: 5 },
        ],
      ],
      2,
      rgba(255, 255, 255, 0.5),
    );
    const data = g.toRgba8();
    expect(data[(5 * 10 + 5) * 4 + 3]).toBe(128);
  });

  it("el difuminado conserva la suma y reparte el valor", () => {
    const values = new Float32Array(41 * 41);
    values[20 * 41 + 20] = 1;
    const blurred = boxBlur(values, 41, 41, 5);
    const sum = blurred.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 4);
    expect(blurred[20 * 41 + 20] ?? 1).toBeLessThan(0.05);
    expect(blurred[20 * 41 + 25] ?? 0).toBeGreaterThan(0);
  });
});

describe("texturas procedurales", () => {
  it("son deterministas: la misma semilla da los mismos píxeles", () => {
    expect(plateTexturePixels("hazard")).toBe(plateTexturePixels("hazard"));
    const a = cracksTexturePixels(CRACKS_SEED_BODY).data;
    const b = cracksTexturePixels(CRACKS_SEED_FLOOR).data;
    expect(a).not.toEqual(b);
  });

  it("las rayas de peligro alternan franjas claras (para teñir con el acento) y negras a partes iguales", () => {
    const hazard = plateTexturePixels("hazard");
    expect(hazard.width).toBe(PLATE_TEXTURE_SIZE);
    const light = share(hazard, ([r, g, b]) => r > 200 && g > 200 && b > 200);
    const dark = share(hazard, ([r, g, b]) => r < 60 && g < 60 && b < 60);
    expect(light).toBeGreaterThan(0.4);
    expect(dark).toBeGreaterThan(0.4);
  });

  it("el desgaste es casi blanco, con manchas y arañazos", () => {
    const grime = plateTexturePixels("grime");
    expect(share(grime, ([r]) => r > 200)).toBeGreaterThan(0.6);
    expect(share(grime, ([r]) => r < 250)).toBeGreaterThan(0.05);
  });

  it("el hormigón es gris con juntas y un recuadro amarillo discontinuo", () => {
    const concrete = concreteTexturePixels();
    expect(concrete.width).toBe(CONCRETE_TEXTURE_SIZE);
    const [r, g, b] = pixel(concrete, 100, 100);
    expect(Math.abs(r - g)).toBeLessThan(10);
    expect(Math.abs(g - b)).toBeLessThan(15);
    // Borde superior del recuadro (y = 312): hay tramos amarillos y huecos.
    const row: boolean[] = [];
    for (let x = 320; x < 700; x += 1) {
      const [pr, pg, pb] = pixel(concrete, x, 312);
      row.push(pr > 180 && pg > 130 && pb < 80);
    }
    expect(row.some(Boolean)).toBe(true);
    expect(row.some((v) => !v)).toBe(true);
  });

  it("las grietas son líneas incandescentes sobre negro", () => {
    const cracks = cracksTexturePixels(CRACKS_SEED_BODY);
    expect(cracks.width).toBe(CRACKS_TEXTURE_SIZE);
    const black = share(cracks, ([r, g, b]) => r < 10 && g < 10 && b < 10);
    const glowing = share(cracks, ([r, g, b]) => r > 200 && g > 90 && b < 120);
    expect(black).toBeGreaterThan(0.5);
    expect(glowing).toBeGreaterThan(0.005);
  });

  it("crea un DataTexture repetible en sRGB con las filas invertidas como un CanvasTexture", () => {
    const pixels: TexturePixels = {
      width: 1,
      height: 2,
      data: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]),
    };
    const texture = createPixelTexture(pixels, { repeat: [1.5, 2] });
    expect(texture).toBeInstanceOf(DataTexture);
    expect(texture.colorSpace).toBe(SRGBColorSpace);
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.repeat.toArray()).toEqual([1.5, 2]);
    const data = texture.image.data as Uint8Array;
    expect([...data.subarray(0, 4)]).toEqual([0, 0, 255, 255]);
    expect([...data.subarray(4, 8)]).toEqual([255, 0, 0, 255]);
    texture.dispose();
  });
});

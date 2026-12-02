/**
 * Texturas procedurales de los acabados, trasladadas de las funciones que las
 * dibujan con `<canvas>` en las referencias de diseño (`tex()` del mecha
 * industrial y `cracks()` del infernal). Se pintan con el rasterizador puro de
 * `raster.ts` y un generador con semilla: el resultado es el mismo en Node y
 * en cualquier navegador.
 *
 * Los píxeles de cada textura se calculan una vez y se reutilizan; cada
 * acabado crea (y libera) su propio `DataTexture` a partir de ellos.
 */

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from "three";

import { parkMiller } from "@/lib/math";

import { hexColor, PixelCanvas, rgba, type Point } from "./raster";

export interface TexturePixels {
  readonly width: number;
  readonly height: number;
  /** RGBA de 8 bits, fila a fila de arriba abajo (como el `<canvas>`). */
  readonly data: Uint8Array;
}

const cache = new Map<string, TexturePixels>();

function memo(key: string, paint: () => PixelCanvas): TexturePixels {
  let pixels = cache.get(key);
  if (!pixels) {
    const canvas = paint();
    pixels = { width: canvas.width, height: canvas.height, data: canvas.toRgba8() };
    cache.set(key, pixels);
  }
  return pixels;
}

/** Lado de las texturas de chapa del mecha industrial. */
export const PLATE_TEXTURE_SIZE = 256;
/** Separación y anchura de las rayas de peligro. */
const HAZARD_PERIOD = 64;
const HAZARD_STRIPE = 32;
const GRIME_SPOTS = 900;
const GRIME_SCRATCHES = 60;

/**
 * Chapa del mecha industrial (`tex(kind)` de la referencia): `hazard` son
 * rayas diagonales claras y negras; `grime`, blanco. Las franjas claras y el
 * blanco se tiñen con el color del material (en las rayas, la zona Acento, que
 * por defecto es el amarillo `#f2b705` de la referencia). Las dos llevan
 * manchas y arañazos de desgaste.
 */
export function plateTexturePixels(kind: "hazard" | "grime"): TexturePixels {
  return memo(`plate:${kind}`, () => {
    const size = PLATE_TEXTURE_SIZE;
    const g = new PixelCanvas(size, size);
    // Misma semilla que la referencia: la longitud del nombre por 97.
    const rnd = parkMiller(kind.length * 97);
    if (kind === "hazard") {
      g.fillRect(0, 0, size, size, hexColor("#ffffff"));
      const ink = hexColor("#17150f");
      // Paralelogramos (i, 0) (i + 32, 0) (i + 288, 256) (i + 256, 256) cada 64 px.
      g.fillWhere((x, y) => {
        const u = (((x - y) % HAZARD_PERIOD) + HAZARD_PERIOD) % HAZARD_PERIOD;
        return u < HAZARD_STRIPE;
      }, ink);
    } else {
      g.fillRect(0, 0, size, size, hexColor("#ffffff"));
    }
    for (let i = 0; i < GRIME_SPOTS; i += 1) {
      const color = rgba(40, 30, 20, rnd() * 0.07);
      const r = rnd() * 10;
      const x = rnd() * size;
      const y = rnd() * size;
      g.fillRect(x, y, r, r, color);
    }
    const scratch = rgba(255, 255, 255, 0.18);
    for (let i = 0; i < GRIME_SCRATCHES; i += 1) {
      const x = rnd() * size;
      const y = rnd() * size;
      const x2 = x + (rnd() - 0.5) * 40;
      const y2 = y + (rnd() - 0.5) * 12;
      g.strokePath([[{ x, y }, { x: x2, y: y2 }]], 1, scratch);
    }
    return g;
  });
}

/** Lado de la textura del suelo de hormigón. */
export const CONCRETE_TEXTURE_SIZE = 1024;
/** Semilla de las motas del hormigón (la referencia usa `Math.random()`). */
export const CONCRETE_SEED = 2207;
const CONCRETE_SPECKS = 9000;
const CONCRETE_GRID = 256;

/** Suelo de hormigón del mecha industrial con juntas y un recuadro discontinuo amarillo. */
export function concreteTexturePixels(): TexturePixels {
  return memo("concrete", () => {
    const size = CONCRETE_TEXTURE_SIZE;
    const g = new PixelCanvas(size, size);
    const rnd = parkMiller(CONCRETE_SEED);
    g.fillRect(0, 0, size, size, hexColor("#4a4a47"));
    for (let i = 0; i < CONCRETE_SPECKS; i += 1) {
      const v = 50 + rnd() * 40;
      const x = rnd() * size;
      const y = rnd() * size;
      const w = 2 + rnd() * 3;
      const h = 2 + rnd() * 3;
      g.fillRect(x, y, w, h, rgba(v, v, v - 4, 0.25));
    }
    const joint = rgba(20, 20, 20, 0.5);
    for (let i = 0; i <= size; i += CONCRETE_GRID) {
      g.strokePath([[{ x: i, y: 0 }, { x: i, y: size }]], 3, joint);
      g.strokePath([[{ x: 0, y: i }, { x: size, y: i }]], 3, joint);
    }
    const corner = 312;
    const side = 400;
    const square: Point[] = [
      { x: corner, y: corner },
      { x: corner + side, y: corner },
      { x: corner + side, y: corner + side },
      { x: corner, y: corner + side },
      { x: corner, y: corner },
    ];
    g.strokePath([square], 14, hexColor("#d9a514"), { dash: [60, 30] });
    return g;
  });
}

/** Lado de la textura de grietas del infernal. */
export const CRACKS_TEXTURE_SIZE = 512;
/** Semillas de la referencia: carrocería y suelo. */
export const CRACKS_SEED_BODY = 1234;
export const CRACKS_SEED_FLOOR = 77;
const CRACK_STEP = 9;

/**
 * Grietas incandescentes del infernal (`cracks(seed)` de la referencia), con
 * el mismo recorrido aleatorio. Se emula el camino actual del `<canvas>`: una
 * grieta hija empieza un camino nuevo y, al volver, la madre sigue añadiendo
 * tramos a ese camino, igual que en la referencia.
 */
export function cracksTexturePixels(seed: number): TexturePixels {
  return memo(`cracks:${seed}`, () => {
    const size = CRACKS_TEXTURE_SIZE;
    const g = new PixelCanvas(size, size);
    g.fillRect(0, 0, size, size, hexColor("#000000"));
    const rnd = parkMiller(seed);
    let path: Point[][] = [];
    let style: { color: ReturnType<typeof hexColor>; shadow: { color: ReturnType<typeof hexColor>; blur: number } | null } = {
      color: hexColor("#ff8a2a"),
      shadow: { color: hexColor("#ff4000"), blur: 10 },
    };
    const lineTo = (x: number, y: number) => {
      const current = path.at(-1);
      if (current) current.push({ x, y });
      else path.push([{ x, y }]);
    };
    const crack = (x0: number, y0: number, angle: number, len: number, w: number): void => {
      path = [[{ x: x0, y: y0 }]];
      let x = x0;
      let y = y0;
      let a = angle;
      for (let i = 0; i < len; i += 1) {
        a += (rnd() - 0.5) * 0.9;
        x += Math.cos(a) * CRACK_STEP;
        y += Math.sin(a) * CRACK_STEP;
        lineTo(x, y);
        if (rnd() < 0.08 && w > 1) crack(x, y, a + (rnd() - 0.5) * 2, len * 0.5, w * 0.6);
      }
      g.strokePath(path, w, style.color, style.shadow ? { shadow: style.shadow } : {});
    };
    for (let i = 0; i < 9; i += 1) {
      const x = rnd() * size;
      const y = rnd() * size;
      const a = rnd() * 6.28;
      const len = 30 + rnd() * 30;
      const w = 3 + rnd() * 2;
      crack(x, y, a, len, w);
    }
    style = { color: hexColor("#ffe0a0"), shadow: null };
    for (let i = 0; i < 5; i += 1) {
      const x = rnd() * size;
      const y = rnd() * size;
      const a = rnd() * 6.28;
      crack(x, y, a, 18, 1.2);
    }
    return g;
  });
}

export interface TextureOptions {
  /** Repeticiones en U y V. */
  readonly repeat?: readonly [number, number];
  readonly anisotropy?: number;
}

/**
 * Textura de three.js con los píxeles dados, en sRGB, repetible y con mipmaps.
 * Las filas se invierten para que la orientación coincida con la de un
 * `CanvasTexture` (que sube el lienzo con `flipY`).
 */
export function createPixelTexture(pixels: TexturePixels, options: TextureOptions = {}): DataTexture {
  const { width, height, data } = pixels;
  const rowBytes = width * 4;
  const flipped = new Uint8Array(data.length);
  for (let row = 0; row < height; row += 1) {
    flipped.set(data.subarray(row * rowBytes, (row + 1) * rowBytes), (height - 1 - row) * rowBytes);
  }
  const texture = new DataTexture(flipped, width, height, RGBAFormat, UnsignedByteType);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  if (options.repeat) texture.repeat.set(options.repeat[0], options.repeat[1]);
  if (options.anisotropy) texture.anisotropy = options.anisotropy;
  texture.needsUpdate = true;
  return texture;
}

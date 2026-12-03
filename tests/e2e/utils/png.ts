import { inflateSync } from "node:zlib";

import type { RgbaImage } from "./pixels";

/**
 * Decodificador PNG mínimo para las capturas de pantalla de Playwright
 * (8 bits por canal, RGB o RGBA, sin entrelazado), sin dependencias: `zlib`
 * de Node para descomprimir y los cinco filtros de fila del estándar.
 */

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const COLOR_TYPE_RGB = 2;
const COLOR_TYPE_RGBA = 6;

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

export function decodePng(buffer: Uint8Array): RgbaImage {
  if (!SIGNATURE.every((byte, i) => buffer[i] === byte)) throw new Error("No es un PNG");
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  let offset = SIGNATURE.length;
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idat: Uint8Array[] = [];
  while (offset + 8 <= buffer.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...buffer.subarray(offset + 4, offset + 8));
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const bitDepth = data[8];
      colorType = data[9] ?? -1;
      const interlace = data[12];
      if (bitDepth !== 8 || interlace !== 0 || (colorType !== COLOR_TYPE_RGB && colorType !== COLOR_TYPE_RGBA)) {
        throw new Error(`PNG no admitido: ${bitDepth} bits, tipo de color ${colorType}, entrelazado ${interlace}`);
      }
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (width <= 0 || height <= 0) throw new Error("PNG sin cabecera");
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = colorType === COLOR_TYPE_RGBA ? 4 : 3;
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error("PNG incompleto");
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[src + x] ?? 0;
      const left = x >= bpp ? (pixels[row + x - bpp] ?? 0) : 0;
      const up = y > 0 ? (pixels[prev + x] ?? 0) : 0;
      const upLeft = y > 0 && x >= bpp ? (pixels[prev + x - bpp] ?? 0) : 0;
      let out: number;
      switch (filter) {
        case 0:
          out = value;
          break;
        case 1:
          out = value + left;
          break;
        case 2:
          out = value + up;
          break;
        case 3:
          out = value + ((left + up) >> 1);
          break;
        case 4:
          out = value + paeth(left, up, upLeft);
          break;
        default:
          throw new Error(`Filtro de fila PNG desconocido: ${filter}`);
      }
      pixels[row + x] = out & 0xff;
    }
  }
  if (bpp === 4) return { width, height, data: pixels };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    rgba[j] = pixels[i] ?? 0;
    rgba[j + 1] = pixels[i + 1] ?? 0;
    rgba[j + 2] = pixels[i + 2] ?? 0;
    rgba[j + 3] = 255;
  }
  return { width, height, data: rgba };
}

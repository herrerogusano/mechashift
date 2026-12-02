/**
 * Rasterizador mínimo en JavaScript puro para las texturas procedurales de los
 * acabados (rayas de peligro, desgaste, hormigón, grietas).
 *
 * Las referencias de diseño dibujan esas texturas con un `<canvas>` 2D. Aquí se
 * reproducen las mismas operaciones (rectángulos, polígonos, trazos con
 * extremos redondeados, discontinuos y sombra difuminada) sobre un búfer RGBA,
 * para que:
 * - sean deterministas (mismo generador con semilla que la referencia),
 * - se puedan comprobar en Node sin DOM,
 * - no dependan de las diferencias de antialiasing entre navegadores.
 *
 * Convenciones: coordenadas en píxeles con el origen arriba a la izquierda,
 * como el `<canvas>`; colores con componentes 0–255 y alfa 0–1; composición
 * `source-over`.
 */

export interface Rgba {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  /** Opacidad 0–1. */
  readonly a: number;
}

/** Color `#rrggbb` con opacidad opcional. */
export function hexColor(hex: string, alpha = 1): Rgba {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) throw new Error(`Color no válido: ${hex}`);
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 0xff, g: (value >> 8) & 0xff, b: value & 0xff, a: alpha };
}

export function rgba(r: number, g: number, b: number, a: number): Rgba {
  return { r, g, b, a };
}

/** Punto de un trazo. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Sombra de un trazo, como `shadowColor` y `shadowBlur` del `<canvas>`. */
export interface StrokeShadow {
  readonly color: Rgba;
  /** `shadowBlur` del `<canvas>`: la desviación típica del difuminado es la mitad. */
  readonly blur: number;
}

/** Pasadas de difuminado de caja que aproximan el gaussiano. */
const BOX_BLUR_PASSES = 3;

export class PixelCanvas {
  /** RGBA con componentes 0–255 en coma flotante (se cuantiza al exportar). */
  private readonly data: Float32Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new Error(`Tamaño no válido: ${width}×${height}`);
    }
    this.data = new Float32Array(width * height * 4);
  }

  /** Mezcla `color` con cobertura `coverage` (0–1) en el píxel `(x, y)`. */
  blend(x: number, y: number, color: Rgba, coverage = 1): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const alpha = color.a * coverage;
    if (alpha <= 0) return;
    const i = (y * this.width + x) * 4;
    const d = this.data;
    const dstA = (d[i + 3] ?? 0) / 255;
    const outA = alpha + dstA * (1 - alpha);
    if (outA <= 0) return;
    const mix = (src: number, dst: number) => (src * alpha + dst * dstA * (1 - alpha)) / outA;
    d[i] = mix(color.r, d[i] ?? 0);
    d[i + 1] = mix(color.g, d[i + 1] ?? 0);
    d[i + 2] = mix(color.b, d[i + 2] ?? 0);
    d[i + 3] = outA * 255;
  }

  /** `fillRect` con cobertura parcial en los bordes (coordenadas fraccionarias). */
  fillRect(x: number, y: number, w: number, h: number, color: Rgba): void {
    if (w <= 0 || h <= 0) return;
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + w));
    const y1 = Math.min(this.height, Math.ceil(y + h));
    for (let py = y0; py < y1; py += 1) {
      const cy = Math.min(py + 1, y + h) - Math.max(py, y);
      if (cy <= 0) continue;
      for (let px = x0; px < x1; px += 1) {
        const cx = Math.min(px + 1, x + w) - Math.max(px, x);
        if (cx > 0) this.blend(px, py, color, cx * cy);
      }
    }
  }

  /**
   * Rellena los píxeles cuyo centro cumple `inside`, con 4×4 submuestras por
   * píxel para suavizar los bordes.
   */
  fillWhere(inside: (x: number, y: number) => boolean, color: Rgba): void {
    const n = 4;
    for (let py = 0; py < this.height; py += 1) {
      for (let px = 0; px < this.width; px += 1) {
        let hits = 0;
        for (let sy = 0; sy < n; sy += 1) {
          for (let sx = 0; sx < n; sx += 1) {
            if (inside(px + (sx + 0.5) / n, py + (sy + 0.5) / n)) hits += 1;
          }
        }
        if (hits > 0) this.blend(px, py, color, hits / (n * n));
      }
    }
  }

  /**
   * Traza un camino (una o varias polilíneas) de grosor `width` con extremos y
   * uniones redondeados. Los tramos se unen sin acumular opacidad, como un único
   * `stroke()` del `<canvas>`. `dash` (`[on, off]`) hace el trazo discontinuo a
   * lo largo del recorrido de cada polilínea.
   */
  strokePath(
    subpaths: readonly (readonly Point[])[],
    width: number,
    color: Rgba,
    options: { readonly shadow?: StrokeShadow; readonly dash?: readonly [number, number] } = {},
  ): void {
    const mask = this.strokeMask(subpaths, width, options.dash);
    if (!mask) return;
    if (options.shadow && options.shadow.blur > 0) {
      const blurred = boxBlur(mask.values, mask.w, mask.h, options.shadow.blur / 2);
      this.blendMask(mask.x, mask.y, mask.w, mask.h, blurred, options.shadow.color);
    }
    this.blendMask(mask.x, mask.y, mask.w, mask.h, mask.values, color);
  }

  /** Exporta a RGBA de 8 bits, fila a fila de arriba abajo. */
  toRgba8(): Uint8Array {
    const out = new Uint8Array(this.data.length);
    for (let i = 0; i < this.data.length; i += 1) out[i] = Math.round(Math.min(255, Math.max(0, this.data[i] ?? 0)));
    return out;
  }

  private blendMask(x0: number, y0: number, w: number, h: number, values: Float32Array, color: Rgba): void {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const c = values[y * w + x] ?? 0;
        if (c > 0) this.blend(x0 + x, y0 + y, color, Math.min(1, c));
      }
    }
  }

  private strokeMask(
    subpaths: readonly (readonly Point[])[],
    width: number,
    dash?: readonly [number, number],
  ): { x: number; y: number; w: number; h: number; values: Float32Array } | null {
    const points = subpaths.flat();
    if (points.length < 2 || width <= 0) return null;
    const half = width / 2;
    // Margen para la sombra difuminada (3 desviaciones típicas de un difuminado de hasta 16 px).
    const margin = Math.ceil(half + 26);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    const x = Math.max(0, Math.floor(minX) - margin);
    const y = Math.max(0, Math.floor(minY) - margin);
    const x1 = Math.min(this.width, Math.ceil(maxX) + margin);
    const y1 = Math.min(this.height, Math.ceil(maxY) + margin);
    const w = x1 - x;
    const h = y1 - y;
    if (w <= 0 || h <= 0) return null;
    const values = new Float32Array(w * h);
    for (const line of subpaths) this.rasterizeLine(line, half, dash, { x, y, x1, y1, w, values });
    return { x, y, w, h, values };
  }

  private rasterizeLine(
    line: readonly Point[],
    half: number,
    dash: readonly [number, number] | undefined,
    box: { x: number; y: number; x1: number; y1: number; w: number; values: Float32Array },
  ): void {
    const { x, y, x1, y1, w, values } = box;
    let travelled = 0;
    for (let s = 1; s < line.length; s += 1) {
      const a = line[s - 1];
      const b = line[s];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSq = dx * dx + dy * dy;
      const length = Math.sqrt(lengthSq);
      const sx0 = Math.max(x, Math.floor(Math.min(a.x, b.x) - half - 1));
      const sy0 = Math.max(y, Math.floor(Math.min(a.y, b.y) - half - 1));
      const sx1 = Math.min(x1, Math.ceil(Math.max(a.x, b.x) + half + 1));
      const sy1 = Math.min(y1, Math.ceil(Math.max(a.y, b.y) + half + 1));
      for (let py = sy0; py < sy1; py += 1) {
        for (let px = sx0; px < sx1; px += 1) {
          const cx = px + 0.5 - a.x;
          const cy = py + 0.5 - a.y;
          const t = lengthSq > 0 ? Math.min(1, Math.max(0, (cx * dx + cy * dy) / lengthSq)) : 0;
          if (dash) {
            const along = travelled + t * length;
            if (along % (dash[0] + dash[1]) >= dash[0]) continue;
          }
          const distance = Math.hypot(cx - t * dx, cy - t * dy);
          const coverage = Math.min(1, Math.max(0, half + 0.5 - distance));
          const k = (py - y) * w + (px - x);
          if (coverage > (values[k] ?? 0)) values[k] = coverage;
        }
      }
      travelled += length;
    }
  }
}

/** Difuminado de caja separable repetido (aproxima un gaussiano de desviación `sigma`). */
export function boxBlur(values: Float32Array, w: number, h: number, sigma: number): Float32Array {
  // Radio de caja que, repetido `BOX_BLUR_PASSES` veces, da la misma varianza.
  const radius = Math.max(1, Math.round((Math.sqrt((12 * sigma * sigma) / BOX_BLUR_PASSES + 1) - 1) / 2));
  let current = Float32Array.from(values);
  let scratch = new Float32Array(values.length);
  const pass = (src: Float32Array, dst: Float32Array, horizontal: boolean) => {
    const lines = horizontal ? h : w;
    const length = horizontal ? w : h;
    const stride = horizontal ? 1 : w;
    const size = 2 * radius + 1;
    for (let line = 0; line < lines; line += 1) {
      const start = horizontal ? line * w : line;
      let sum = 0;
      for (let i = -radius; i <= radius; i += 1) {
        if (i >= 0 && i < length) sum += src[start + i * stride] ?? 0;
      }
      for (let i = 0; i < length; i += 1) {
        dst[start + i * stride] = sum / size;
        const out = i - radius;
        const into = i + radius + 1;
        if (out >= 0) sum -= src[start + out * stride] ?? 0;
        if (into < length) sum += src[start + into * stride] ?? 0;
      }
    }
  };
  for (let p = 0; p < BOX_BLUR_PASSES; p += 1) {
    pass(current, scratch, true);
    [current, scratch] = [scratch, current];
    pass(current, scratch, false);
    [current, scratch] = [scratch, current];
  }
  return current;
}

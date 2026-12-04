import type { RgbaImage } from "./pixels";

/**
 * Medidas de destellos y de variación de luminancia en una secuencia de
 * capturas, con el criterio de destello general de WCAG 2.3.1:
 *
 * - luminancia relativa (sRGB lineal, `0,2126 R + 0,7152 G + 0,0722 B`), de 0 a 1;
 * - un «cambio grande» es una variación de 0,1 o más (10 % de la luminancia
 *   máxima) en sentido contrario a la anterior, con la imagen más oscura por
 *   debajo de 0,8; un destello es un par de cambios grandes opuestos;
 * - se cuentan los cambios grandes dentro de cada ventana de un segundo y se
 *   da el máximo. Más de 3 destellos por segundo (6 cambios) incumplen WCAG;
 *   la tarea 06b pide menos de 3 cambios grandes por segundo.
 *
 * Se miden la pantalla completa y nueve zonas (rejilla de 3 × 3, cada una del
 * orden del área mínima de WCAG: un 11 % de la pantalla), y, como medida de
 * parpadeo fino (rejilla del suelo, aristas), bloques pequeños.
 */

/** Variación mínima de luminancia relativa de un cambio grande (WCAG). */
export const FLASH_DELTA = 0.1;
/** La imagen más oscura de un cambio grande debe estar por debajo de esta luminancia (WCAG). */
export const FLASH_DARK_LIMIT = 0.8;
/** Zonas por lado de la rejilla de áreas «grandes» (3 × 3). */
export const ZONE_GRID = 3;
/** Lado, en píxeles de la captura, de los bloques de parpadeo fino. */
export const BLOCK_SIZE = 8;

const SRGB_TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i += 1) {
  const c = i / 255;
  SRGB_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa de cada píxel. */
export function luminanceMap(image: RgbaImage): Float64Array {
  const out = new Float64Array(image.width * image.height);
  for (let p = 0; p < out.length; p += 1) {
    const r = SRGB_TO_LINEAR[image.data[p * 4] ?? 0] ?? 0;
    const g = SRGB_TO_LINEAR[image.data[p * 4 + 1] ?? 0] ?? 0;
    const b = SRGB_TO_LINEAR[image.data[p * 4 + 2] ?? 0] ?? 0;
    out[p] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return out;
}

/** Luminancia media de cada celda de una rejilla de `cols × rows` sobre la imagen. */
export function cellMeans(luminance: Float64Array, width: number, height: number, cols: number, rows: number): number[] {
  const sums = new Array<number>(cols * rows).fill(0);
  const counts = new Array<number>(cols * rows).fill(0);
  for (let y = 0; y < height; y += 1) {
    const cy = Math.min(rows - 1, Math.floor((y * rows) / height));
    for (let x = 0; x < width; x += 1) {
      const cx = Math.min(cols - 1, Math.floor((x * cols) / width));
      const cell = cy * cols + cx;
      sums[cell] = (sums[cell] ?? 0) + (luminance[y * width + x] ?? 0);
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }
  return sums.map((sum, i) => sum / Math.max(1, counts[i] ?? 1));
}

/**
 * Instantes (índices de muestra) de los cambios grandes de una serie de
 * luminancias: cada vez que la serie se aleja `FLASH_DELTA` o más del último
 * extremo en sentido contrario al cambio anterior, con el lado oscuro por
 * debajo de `FLASH_DARK_LIMIT`.
 */
export function largeTransitions(series: readonly number[]): number[] {
  const out: number[] = [];
  const first = series[0];
  if (first === undefined) return out;
  // Antes del primer cambio, mínimo y máximo hasta ahora; después, el extremo en el sentido del último.
  let low = first;
  let high = first;
  let direction = 0;
  for (let i = 1; i < series.length; i += 1) {
    const value = series[i] ?? 0;
    const rises = direction <= 0 && value - low >= FLASH_DELTA && low < FLASH_DARK_LIMIT;
    const falls = direction >= 0 && high - value >= FLASH_DELTA && value < FLASH_DARK_LIMIT;
    if (rises || falls) {
      out.push(i);
      direction = rises ? 1 : -1;
      low = value;
      high = value;
      continue;
    }
    low = Math.min(low, value);
    high = Math.max(high, value);
    // Tras un cambio, el extremo de referencia es el del sentido en que va la serie.
    if (direction > 0) low = value;
    if (direction < 0) high = value;
  }
  return out;
}

/** Máximo de instantes dentro de cualquier ventana de `windowSamples` muestras seguidas. */
export function maxInWindow(times: readonly number[], windowSamples: number): number {
  let best = 0;
  let start = 0;
  for (let end = 0; end < times.length; end += 1) {
    while ((times[end] ?? 0) - (times[start] ?? 0) >= windowSamples) start += 1;
    best = Math.max(best, end - start + 1);
  }
  return best;
}

export interface FlickerReport {
  /** Muestras por segundo de la secuencia. */
  readonly fps: number;
  readonly frames: number;
  /** Cambios grandes de la pantalla completa en el peor segundo. */
  readonly fullScreenPerSecond: number;
  /** Cambios grandes de la peor de las nueve zonas en su peor segundo. */
  readonly zonePerSecond: number;
  /** Fracción de la pantalla (bloques pequeños) con más de 3 cambios grandes en algún segundo. */
  readonly flickerArea: number;
  /** Variación media de la luminancia de la pantalla por segundo (suma de |ΔL| / duración). */
  readonly meanVariationPerSecond: number;
  /** Mayor salto de la luminancia media de la pantalla entre dos muestras seguidas. */
  readonly maxFrameStep: number;
  /** Mayor salto de la luminancia media de una zona entre dos muestras seguidas. */
  readonly maxZoneStep: number;
  /** Variación media por píxel entre muestras seguidas (|ΔL| medio, movimiento y parpadeo). */
  readonly meanPixelChange: number;
  /** Luminancia media de la pantalla en cada muestra. */
  readonly series: readonly number[];
}

/** Mide una secuencia de capturas tomadas a `fps` muestras por segundo. */
export function measureFlicker(frames: readonly RgbaImage[], fps: number): FlickerReport {
  const first = frames[0];
  if (!first) throw new Error("Secuencia vacía");
  const { width, height } = first;
  const blockCols = Math.max(1, Math.floor(width / BLOCK_SIZE));
  const blockRows = Math.max(1, Math.floor(height / BLOCK_SIZE));
  const fullSeries: number[] = [];
  const zoneSeries: number[][] = Array.from({ length: ZONE_GRID * ZONE_GRID }, () => []);
  const blockSeries: number[][] = Array.from({ length: blockCols * blockRows }, () => []);
  let pixelChange = 0;
  let previous: Float64Array | null = null;
  for (const frame of frames) {
    if (frame.width !== width || frame.height !== height) throw new Error("Capturas de distinto tamaño");
    const lum = luminanceMap(frame);
    let total = 0;
    for (const value of lum) total += value;
    fullSeries.push(total / lum.length);
    cellMeans(lum, width, height, ZONE_GRID, ZONE_GRID).forEach((v, i) => zoneSeries[i]?.push(v));
    cellMeans(lum, width, height, blockCols, blockRows).forEach((v, i) => blockSeries[i]?.push(v));
    if (previous) {
      let sum = 0;
      for (let p = 0; p < lum.length; p += 1) sum += Math.abs((lum[p] ?? 0) - (previous[p] ?? 0));
      pixelChange += sum / lum.length;
    }
    previous = lum;
  }
  const windowSamples = Math.max(1, Math.round(fps));
  const step = (series: readonly number[]) =>
    series.slice(1).reduce((best, v, i) => Math.max(best, Math.abs(v - (series[i] ?? v))), 0);
  const variation = fullSeries.slice(1).reduce((sum, v, i) => sum + Math.abs(v - (fullSeries[i] ?? v)), 0);
  const duration = (frames.length - 1) / fps;
  const flickering = blockSeries.filter((series) => maxInWindow(largeTransitions(series), windowSamples) > 3).length;
  return {
    fps,
    frames: frames.length,
    fullScreenPerSecond: maxInWindow(largeTransitions(fullSeries), windowSamples),
    zonePerSecond: Math.max(...zoneSeries.map((series) => maxInWindow(largeTransitions(series), windowSamples))),
    flickerArea: flickering / blockSeries.length,
    meanVariationPerSecond: duration > 0 ? variation / duration : 0,
    maxFrameStep: step(fullSeries),
    maxZoneStep: Math.max(...zoneSeries.map(step)),
    meanPixelChange: frames.length > 1 ? pixelChange / (frames.length - 1) : 0,
    series: fullSeries,
  };
}

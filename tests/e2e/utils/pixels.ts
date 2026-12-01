/**
 * Comparación de capturas RGBA sin dependencias del navegador.
 *
 * Se compara por diferencia de píxeles, nunca contra una imagen de referencia:
 * el render varía según la GPU y el rasterizador.
 */

/** Imagen RGBA (4 bytes por píxel, fila a fila). */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/**
 * Diferencia máxima por canal (0–255) que todavía se considera «el mismo
 * color». Absorbe el ruido de antialiasing y del reescalado de la captura.
 */
export const DEFAULT_CHANNEL_TOLERANCE = 8;

function assertWellFormed(image: RgbaImage): void {
  if (image.width <= 0 || image.height <= 0) {
    throw new Error(`Imagen vacía: ${image.width}×${image.height}`);
  }
  if (image.data.length !== image.width * image.height * 4) {
    throw new Error(
      `Tamaño de datos incoherente: ${image.data.length} bytes para ${image.width}×${image.height}`,
    );
  }
}

function channel(data: Uint8Array, index: number): number {
  return data[index] ?? 0;
}

function pixelsDiffer(
  a: Uint8Array,
  aOffset: number,
  b: Uint8Array,
  bOffset: number,
  tolerance: number,
): boolean {
  for (let c = 0; c < 4; c += 1) {
    if (Math.abs(channel(a, aOffset + c) - channel(b, bOffset + c)) > tolerance) {
      return true;
    }
  }
  return false;
}

/**
 * Proporción (0–1) de píxeles cuyo color se aleja del primer píxel más que la
 * tolerancia. Un lienzo vacío o de un solo color devuelve 0.
 */
export function nonUniformRatio(
  image: RgbaImage,
  tolerance: number = DEFAULT_CHANNEL_TOLERANCE,
): number {
  assertWellFormed(image);
  const total = image.width * image.height;
  let different = 0;
  for (let p = 0; p < total; p += 1) {
    if (pixelsDiffer(image.data, 0, image.data, p * 4, tolerance)) {
      different += 1;
    }
  }
  return different / total;
}

/**
 * Proporción (0–1) de píxeles que cambian entre dos capturas del mismo tamaño.
 */
export function diffRatio(
  a: RgbaImage,
  b: RgbaImage,
  tolerance: number = DEFAULT_CHANNEL_TOLERANCE,
): number {
  assertWellFormed(a);
  assertWellFormed(b);
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(
      `Las capturas no tienen el mismo tamaño: ${a.width}×${a.height} y ${b.width}×${b.height}`,
    );
  }
  const total = a.width * a.height;
  let different = 0;
  for (let p = 0; p < total; p += 1) {
    if (pixelsDiffer(a.data, p * 4, b.data, p * 4, tolerance)) {
      different += 1;
    }
  }
  return different / total;
}

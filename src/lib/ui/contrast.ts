/**
 * Contraste de color según WCAG 2.x (luminancia relativa y razón de
 * contraste) y colores de la interfaz derivados del acento del acabado.
 */

import { parseHexColor } from "./colors";

/** Razón mínima de contraste AA para texto normal. */
export const AA_CONTRAST = 4.5;

export type Rgb = readonly [number, number, number];

/** Componentes 0–255 de un hexadecimal `#RRGGBB` (con o sin `#`). */
export function hexToRgb(hex: string): Rgb {
  const normalized = parseHexColor(hex);
  if (!normalized) throw new Error(`Color no válido: ${hex}`);
  const value = Number.parseInt(normalized.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa (0–1). */
export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
}

/** Razón de contraste entre dos colores (1–21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Color `top` con opacidad `alpha` sobre un fondo opaco `bottom`. */
export function composite(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [
    top[0] * alpha + bottom[0] * (1 - alpha),
    top[1] * alpha + bottom[1] * (1 - alpha),
    top[2] * alpha + bottom[2] * (1 - alpha),
  ];
}

export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Texto oscuro y claro de la interfaz. */
export const INK_DARK = "#0B0D12";
export const INK_LIGHT = "#FFFFFF";

/** Texto (oscuro o claro) con más contraste sobre un fondo `background`. */
export function readableTextOn(background: string): string {
  const bg = hexToRgb(background);
  return contrastRatio(hexToRgb(INK_DARK), bg) >= contrastRatio(hexToRgb(INK_LIGHT), bg) ? INK_DARK : INK_LIGHT;
}

/**
 * Cristal neutro de los paneles: color y opacidad. Algo más opaco que el de la
 * maqueta 05 (0,55) para que el texto cumpla AA sobre cualquier fondo de la
 * escena, también los claros de low-poly, cómic y juguete.
 */
export const GLASS = { color: "#0E1016", alpha: 0.72 } as const;
/** Texto secundario sobre el cristal: blanco roto con esta opacidad. */
export const MUTED_TEXT = { color: "#F3F5F8", alpha: 0.8 } as const;

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];

/** Color del cristal sobre los dos fondos extremos (blanco y negro). */
export function glassExtremes(): readonly [Rgb, Rgb] {
  const glass = hexToRgb(GLASS.color);
  return [composite(glass, GLASS.alpha, WHITE), composite(glass, GLASS.alpha, BLACK)];
}

/** Peor contraste de un color de texto sobre el cristal, sea cual sea el fondo de la escena. */
export function worstContrastOnGlass(text: Rgb): number {
  return Math.min(...glassExtremes().map((glass) => contrastRatio(text, glass)));
}

/** Texto secundario ya mezclado con el cristal en el peor caso (fondo blanco). */
export function mutedTextOnGlass(): Rgb {
  const [overWhite] = glassExtremes();
  return composite(hexToRgb(MUTED_TEXT.color), MUTED_TEXT.alpha, overWhite);
}

/** Paso con el que se aclara el acento hasta que se lee sobre el cristal. */
const LIGHTEN_STEP = 0.02;

/**
 * Acento para texto sobre el cristal (estado de la telemetría, marca): el
 * propio acento si ya cumple AA sobre el cristal con cualquier fondo, o el
 * acento aclarado hacia el blanco lo justo para cumplirlo.
 */
export function accentTextOnGlass(accent: string): string {
  const base = hexToRgb(accent);
  for (let t = 0; t <= 1; t += LIGHTEN_STEP) {
    const candidate = mix(base, WHITE, t);
    // Se compara el color ya redondeado, que es el que se pinta.
    const rounded = hexToRgb(rgbToHex(candidate));
    if (worstContrastOnGlass(rounded) >= AA_CONTRAST) return rgbToHex(rounded);
  }
  return INK_LIGHT;
}

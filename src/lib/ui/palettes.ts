/**
 * Paletas rápidas: las ocho de `docs/design/web/02-configurador-panel-lateral.html`
 * (`.pal`, con sus cuatro colores en el orden carrocería, detalles, acento y
 * luces), normalizadas a `#RRGGBB` en mayúsculas.
 */

import type { ZoneColors } from "@/lib/finishes/types";

export interface Palette {
  readonly id: string;
  /** Nombre visible; el botón se llama «Paleta <nombre>». */
  readonly name: string;
  readonly colors: ZoneColors;
}

export const PALETTES: readonly Palette[] = [
  { id: "atardecer", name: "Atardecer", colors: { body: "#E4573D", details: "#33414F", accent: "#FFD166", lights: "#7AF0FF" } },
  { id: "medianoche", name: "Medianoche", colors: { body: "#1B2A4A", details: "#0D1222", accent: "#9FB4FF", lights: "#FFFFFF" } },
  { id: "bosque", name: "Bosque", colors: { body: "#2F6B3F", details: "#1D2A22", accent: "#D9B36A", lights: "#C6FF7A" } },
  { id: "polar", name: "Polar", colors: { body: "#EEF3F7", details: "#7D8A96", accent: "#2B6CFF", lights: "#7AD7FF" } },
  { id: "lava", name: "Lava", colors: { body: "#2A1D18", details: "#141012", accent: "#FF6A1A", lights: "#FF3A0A" } },
  { id: "pista", name: "Pista", colors: { body: "#FFD23F", details: "#14121F", accent: "#FF3B5C", lights: "#FFFFFF" } },
  { id: "arena", name: "Arena", colors: { body: "#D8B98A", details: "#6B5A44", accent: "#2F2A24", lights: "#FFE6A0" } },
  { id: "ciber", name: "Ciber", colors: { body: "#0B0E16", details: "#3B4CFF", accent: "#FF3DF2", lights: "#19F0FF" } },
];

/** Nombre accesible del botón de una paleta. */
export function paletteLabel(palette: Palette): string {
  return `Paleta ${palette.name}`;
}

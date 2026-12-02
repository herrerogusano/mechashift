/**
 * Validación y formato de los colores que escribe el usuario.
 *
 * Se aceptan hexadecimales de 6 dígitos, en mayúsculas o minúsculas, con o sin
 * `#`, y con espacios alrededor. El valor normalizado es `#RRGGBB` en
 * mayúsculas: así se guarda, se muestra y se expone en `data-colors`.
 */

import type { ColorZone, ZoneColors } from "@/lib/finishes/types";

const HEX6 = /^#?([0-9a-fA-F]{6})$/;

/** Hexadecimal normalizado (`#RRGGBB` en mayúsculas), o `null` si el texto no es válido. */
export function parseHexColor(input: string): string | null {
  const match = HEX6.exec(input.trim());
  const digits = match?.[1];
  return digits ? `#${digits.toUpperCase()}` : null;
}

export function isHexColor(input: string): boolean {
  return parseHexColor(input) !== null;
}

/** Zonas de color en el orden de la interfaz y de `data-colors`. */
export const COLOR_ZONES: readonly ColorZone[] = ["body", "details", "accent", "lights"];

/** Nombre visible de cada zona. */
export const ZONE_LABELS: Readonly<Record<ColorZone, string>> = {
  body: "Carrocería",
  details: "Detalles",
  accent: "Acento",
  lights: "Luces",
};

/** Mensaje del campo hexadecimal cuando el texto no es un color válido. */
export const HEX_ERROR_MESSAGE = "Escribe un color hexadecimal de 6 dígitos, por ejemplo #E4573D.";

/** Los cuatro colores normalizados, separados por comas, en el orden de `COLOR_ZONES` (`data-colors`). */
export function serializeZoneColors(colors: ZoneColors): string {
  return COLOR_ZONES.map((zone) => parseHexColor(colors[zone]) ?? colors[zone]).join(",");
}

/** Copia de `colors` con una zona cambiada. */
export function withZoneColor(colors: ZoneColors, zone: ColorZone, value: string): ZoneColors {
  return { ...colors, [zone]: value };
}

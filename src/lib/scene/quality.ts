/**
 * Calidad adaptable: densidad de píxeles del render y nivel de calidad de los
 * efectos de los acabados. El ajuste fino (dispositivos lentos medidos en
 * tiempo real) es de la tarea 6.
 */

/** Densidad máxima en pantallas grandes (igual que la referencia de diseño). */
export const MAX_PIXEL_RATIO_DESKTOP = 2;
/** Densidad máxima en pantallas pequeñas o táctiles, para no disparar el coste en móvil. */
export const MAX_PIXEL_RATIO_MOBILE = 1.5;
/** Lado corto (px CSS) por debajo del cual se considera pantalla pequeña. */
export const SMALL_SCREEN_SHORT_SIDE = 768;

export interface DisplayInfo {
  readonly devicePixelRatio: number;
  readonly width: number;
  readonly height: number;
  /** Puntero principal impreciso (táctil). */
  readonly coarsePointer: boolean;
}

/**
 * Nivel de calidad de los efectos:
 * - `high`: los efectos de la referencia tal cual.
 * - `low` (pantalla táctil o muy pequeña): resplandor a media resolución, la
 *   mitad de partículas y mapas de sombra más pequeños (ver `QUALITY_SETTINGS`),
 *   y el contorno del cómic más fino y solo en las mallas principales (ver
 *   `createComicPipeline`).
 */
export type QualityLevel = "high" | "low";

export interface QualitySettings {
  /** Lado máximo de los mapas de sombra. */
  readonly maxShadowMapSize: number;
  /** Escala de la resolución del resplandor (bloom) respecto al lienzo. */
  readonly bloomResolutionScale: number;
  /** Escala del número de partículas del entorno (fuego, polvo). */
  readonly particleScale: number;
}

export const QUALITY_SETTINGS: Readonly<Record<QualityLevel, QualitySettings>> = {
  high: { maxShadowMapSize: 2048, bloomResolutionScale: 1, particleScale: 1 },
  low: { maxShadowMapSize: 1024, bloomResolutionScale: 0.5, particleScale: 0.5 },
};

/**
 * Lado corto (px CSS) por debajo del cual los efectos caros se reducen: un
 * teléfono, también en horizontal. Una ventana de escritorio de 1280 × 720
 * mantiene la calidad alta.
 */
export const LOW_QUALITY_SHORT_SIDE = 600;

function isSmallDisplay(display: DisplayInfo): boolean {
  return Math.min(display.width, display.height) < SMALL_SCREEN_SHORT_SIDE || display.coarsePointer;
}

/** Densidad de píxeles con la que se renderiza el lienzo. */
export function renderPixelRatio(display: DisplayInfo): number {
  const dpr = Number.isFinite(display.devicePixelRatio) && display.devicePixelRatio > 0 ? display.devicePixelRatio : 1;
  return Math.min(dpr, isSmallDisplay(display) ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP);
}

/** Nivel de calidad de los efectos: bajo en pantallas táctiles o muy pequeñas. */
export function qualityLevel(display: DisplayInfo): QualityLevel {
  return display.coarsePointer || Math.min(display.width, display.height) < LOW_QUALITY_SHORT_SIDE ? "low" : "high";
}

/** Número de partículas para un nivel de calidad (al menos una). */
export function scaledCount(count: number, quality: QualityLevel): number {
  return Math.max(1, Math.round(count * QUALITY_SETTINGS[quality].particleScale));
}

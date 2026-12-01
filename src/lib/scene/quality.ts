/**
 * Calidad adaptable mínima: límite de densidad de píxeles del render.
 * El ajuste fino (dispositivos lentos, partículas, efectos) es de la tarea 6.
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

/** Densidad de píxeles con la que se renderiza el lienzo. */
export function renderPixelRatio(display: DisplayInfo): number {
  const dpr = Number.isFinite(display.devicePixelRatio) && display.devicePixelRatio > 0 ? display.devicePixelRatio : 1;
  const small = Math.min(display.width, display.height) < SMALL_SCREEN_SHORT_SIDE || display.coarsePointer;
  return Math.min(dpr, small ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP);
}

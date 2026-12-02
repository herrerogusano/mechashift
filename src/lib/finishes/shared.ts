/**
 * Valores comunes a varios acabados.
 */

import { FRAMING } from "@/lib/scene/framing";

/** Giro del encuadre normal por defecto del núcleo común (`STYLE.sweep ?? 0.32`). */
export const DEFAULT_SWEEP = FRAMING.sweep;

/** Intensidad por defecto de la luz de los ojos (`STYLE.eyeLight ?? 1.5`). */
export const DEFAULT_EYE_LIGHT = 1.5;

/** Velocidad por defecto de las chispas (`STYLE.sparkSpeed ?? 3.2`). */
export const DEFAULT_SPARK_SPEED = 3.2;

/** Tamaño por defecto de las chispas (`STYLE.sparkSize ?? 0.09`). */
export const DEFAULT_SPARK_SIZE = 0.09;

/**
 * Paneles de la interfaz provisional. Se usan con algo más de opacidad que los
 * paneles de cristal de las referencias para garantizar el contraste del texto
 * sobre la escena 3D (la interfaz definitiva es de la tarea 3).
 */
export const LIGHT_PANEL = "rgba(255, 255, 255, 0.62)";
export const DARK_PANEL = "rgba(8, 10, 16, 0.62)";

/** Ángulo para mirar hacia abajo los planos del suelo. */
export const FLOOR_ROTATION_X = -Math.PI / 2;

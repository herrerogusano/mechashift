/**
 * Lógica pura de la sonda WebGL: rotación del objeto en función del tiempo.
 *
 * Es determinista (sin `Math.random()`): para un mismo tiempo devuelve siempre
 * la misma rotación, de modo que las pruebas pueden razonar sobre ella.
 */

export interface ProbeRotation {
  /** Rotación sobre el eje X, en radianes, dentro de `[0, 2π)`. */
  readonly x: number;
  /** Rotación sobre el eje Y, en radianes, dentro de `[0, 2π)`. */
  readonly y: number;
}

/** Velocidades angulares de la sonda, en radianes por segundo. */
export const PROBE_ANGULAR_SPEED = {
  x: 0.35,
  y: 0.9,
} as const;

const FULL_TURN = Math.PI * 2;

/** Normaliza un ángulo a `[0, 2π)`. */
export function wrapAngle(angle: number): number {
  const wrapped = angle % FULL_TURN;
  return wrapped < 0 ? wrapped + FULL_TURN : wrapped;
}

/**
 * Rotación de la sonda a los `elapsedSeconds` segundos de animación.
 * Un tiempo negativo o no finito se trata como 0.
 */
export function probeRotationAt(
  elapsedSeconds: number,
  speed: { readonly x: number; readonly y: number } = PROBE_ANGULAR_SPEED,
): ProbeRotation {
  const t = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0 ? elapsedSeconds : 0;
  return {
    x: wrapAngle(t * speed.x),
    y: wrapAngle(t * speed.y),
  };
}

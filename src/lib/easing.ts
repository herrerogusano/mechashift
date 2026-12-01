/**
 * Curvas de aceleración puras, equivalentes a las de GSAP que usan las
 * referencias de diseño. Se implementan aquí para que `poseAt` no dependa de
 * GSAP y sea una función pura comprobable en Node.
 */

/** Curva de 0 a 1: `ease(0) = 0` y `ease(1) = 1`. */
export type EasingFn = (t: number) => number;

export const linear: EasingFn = (t) => t;

/**
 * `powerN.inOut` de GSAP: `power1` es cuadrática, `power2` cúbica, `power3`
 * cuártica… (exponente `N + 1`).
 */
export function powerInOut(power: number): EasingFn {
  const exponent = power + 1;
  return (t) => (t < 0.5 ? Math.pow(2 * t, exponent) / 2 : 1 - Math.pow(2 * (1 - t), exponent) / 2);
}

/** `power2.inOut` de GSAP (cúbica). */
export const power2InOut: EasingFn = powerInOut(2);

/** `power3.inOut` de GSAP (cuártica). Curva por defecto del núcleo de la referencia. */
export const power3InOut: EasingFn = powerInOut(3);

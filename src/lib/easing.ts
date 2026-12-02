/**
 * Curvas de aceleración puras, equivalentes a las de GSAP 3.12.5 (la versión
 * que cargan las referencias de diseño). Se implementan aquí para que `poseAt`
 * no dependa de GSAP y sea una función pura comprobable en Node.
 *
 * Todas cumplen `ease(0) = 0` y `ease(1) = 1`. Las curvas con rebote (`back`,
 * `elastic`) se salen de `[0, 1]` a mitad de camino: la pieza se pasa de su
 * destino y vuelve.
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

/** `powerN.in` de GSAP (exponente `N + 1`). */
export function powerIn(power: number): EasingFn {
  const exponent = power + 1;
  return (t) => Math.pow(t, exponent);
}

/** `power2.inOut` de GSAP (cúbica). */
export const power2InOut: EasingFn = powerInOut(2);

/** `power3.inOut` de GSAP (cuártica). Curva por defecto del núcleo de la referencia. */
export const power3InOut: EasingFn = powerInOut(3);

/** `power4.inOut` de GSAP (quíntica). */
export const power4InOut: EasingFn = powerInOut(4);

/** `power4.in` de GSAP: arranca despacio y llega a tope (golpe final). */
export const power4In: EasingFn = powerIn(4);

/** `inOut` de GSAP construido a partir de su curva `out`. */
function inOutFromOut(easeOut: EasingFn): EasingFn {
  return (t) => (t < 0.5 ? (1 - easeOut(1 - t * 2)) / 2 : 0.5 + easeOut((t - 0.5) * 2) / 2);
}

/** Sobrepaso por defecto de `back` en GSAP. */
export const DEFAULT_BACK_OVERSHOOT = 1.70158;

/** `back.out(overshoot)` de GSAP. */
export function backOut(overshoot: number = DEFAULT_BACK_OVERSHOOT): EasingFn {
  return (t) => {
    if (!t) return 0;
    const p = t - 1;
    return p * p * ((overshoot + 1) * p + overshoot) + 1;
  };
}

/** `back.inOut(overshoot)` de GSAP: se pasa por los dos extremos. */
export function backInOut(overshoot: number = DEFAULT_BACK_OVERSHOOT): EasingFn {
  return inOutFromOut(backOut(overshoot));
}

/** `elastic.out(amplitude, period)` de GSAP: muelle que oscila alrededor del destino. */
export function elasticOut(amplitude = 1, period = 0.3): EasingFn {
  const p1 = amplitude >= 1 ? amplitude : 1;
  const p2 = period / (amplitude < 1 ? amplitude : 1);
  const p3 = (p2 / (2 * Math.PI)) * (Math.asin(1 / p1) || 0);
  const angular = (2 * Math.PI) / p2;
  return (t) => (t === 1 ? 1 : p1 * Math.pow(2, -10 * t) * Math.sin((t - p3) * angular) + 1);
}

/** `expo.in` de GSAP 3.12.5. */
const expoIn: EasingFn = (t) => (t ? Math.pow(2, 10 * (t - 1)) : 0);

/** `expo.inOut` de GSAP 3.12.5: arranque y frenada muy bruscos. */
export const expoInOut: EasingFn = (t) => (t < 0.5 ? expoIn(t * 2) / 2 : 1 - expoIn((1 - t) * 2) / 2);

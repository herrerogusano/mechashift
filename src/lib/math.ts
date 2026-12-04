/**
 * Utilidades numéricas puras compartidas por rigs, ritmo y escena.
 */

export type Vec3 = readonly [number, number, number];

export const TAU = Math.PI * 2;
export const HALF_PI = Math.PI / 2;

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Paso suave de Hermite entre `edge0` y `edge1` (equivale a `smooth(a, b, v)`
 * de las referencias de diseño): 0 antes de `edge0`, 1 después de `edge1`.
 */
export function smoothRange(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function lengthVec3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

/** Gira `v` un ángulo `angle` (radianes) alrededor del eje Y, como `Vector3.applyAxisAngle(Y, angle)`. */
export function rotateY(v: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** Cambia la longitud de `v` sin cambiar su dirección (como `Vector3.setLength`). */
export function withLength(v: Vec3, length: number): Vec3 {
  const current = lengthVec3(v);
  if (current === 0) {
    return [0, 0, 0];
  }
  const k = length / current;
  return [v[0] * k, v[1] * k, v[2] * k];
}

/**
 * Generador pseudoaleatorio de Park-Miller (el mismo que usan las referencias
 * de diseño para colocar la decoración del entorno). Determinista: con la misma
 * semilla devuelve siempre la misma secuencia en `(0, 1)`.
 */
export function parkMiller(seed: number): () => number {
  let state = Math.floor(Math.abs(seed)) % 2147483647 || 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Valores que se descartan al empezar una secuencia con semilla de texto. */
const TEXT_SEED_WARM_UP = 4;

/**
 * Generador con semilla a partir de un texto (por ejemplo, el id de un suceso):
 * hash FNV-1a de 32 bits mezclado con el finalizador de murmur3 y Park-Miller,
 * descartando los primeros valores. Con
 * semillas parecidas («micro-1-1», «micro-1-2»), Park-Miller daría primeros
 * valores casi iguales; el hash y el descarte los separan.
 */
export function textRandom(text: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  // Finalizador de murmur3 (`fmix32`): sin él, textos que solo cambian en el último carácter
  // («clank-1», «clank-2»…) dan hashes en progresión aritmética y Park-Miller los convierte en
  // valores con paso fijo (una rampa periódica).
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  const random = parkMiller((hash % 2147482647) + 1);
  for (let i = 0; i < TEXT_SEED_WARM_UP; i += 1) random();
  return random;
}

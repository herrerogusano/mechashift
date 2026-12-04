/**
 * Lo afinado de un golpe: qué parte de la energía de los medios se concentra
 * en sus pocos picos más fuertes. Un golpe de impacto (ruido filtrado, cuerpo
 * grave corto) la reparte; una nota, una campana o una lámina de xilófono la
 * concentran en uno o pocos tonos.
 *
 * Medida (la de la revisión 06b-r3): espectro de potencia de 0,3 s desde 10 ms
 * después del ataque (ventana de Hann), en la banda de 300 Hz a 4 kHz; se toman
 * uno a uno los 5 picos más fuertes, cada uno con ±2 % de su frecuencia, y se
 * divide su energía por la de toda la banda.
 */

export const TONAL_BAND: readonly [number, number] = [300, 4000];
export const TONAL_PEAKS = 5;
/** Anchura de cada pico, como fracción de su frecuencia. */
export const TONAL_PEAK_WIDTH = 0.02;
/** Inicio y duración de la ventana tras el ataque, en segundos. */
export const TONAL_OFFSET = 0.01;
export const TONAL_WINDOW = 0.3;
const FFT_SIZE = 1 << 15;

/** FFT compleja en el sitio (radix 2). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k += 1) {
        const wr = Math.cos(step * k);
        const wi = Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = wr * (re[b] ?? 0) - wi * (im[b] ?? 0);
        const ti = wr * (im[b] ?? 0) + wi * (re[b] ?? 0);
        re[b] = (re[a] ?? 0) - tr;
        im[b] = (im[a] ?? 0) - ti;
        re[a] = (re[a] ?? 0) + tr;
        im[a] = (im[a] ?? 0) + ti;
      }
    }
  }
}

/** Espectro de potencia de `samples[start, start + length)` con ventana de Hann. */
export function powerSpectrum(samples: ArrayLike<number>, start: number, length: number): Float64Array {
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  const n = Math.min(length, FFT_SIZE);
  for (let i = 0; i < n; i += 1) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, n - 1));
    re[i] = (samples[start + i] ?? 0) * w;
  }
  fft(re, im);
  const power = new Float64Array(FFT_SIZE / 2 + 1);
  for (let k = 0; k < power.length; k += 1) power[k] = (re[k] ?? 0) ** 2 + (im[k] ?? 0) ** 2;
  return power;
}

/**
 * Fracción (0–1) de la energía de la banda de medios en sus 5 picos más
 * fuertes, para un golpe que empieza en `attack` segundos.
 */
export function peakConcentration(samples: ArrayLike<number>, sampleRate: number, attack: number): number {
  const power = powerSpectrum(samples, Math.round((attack + TONAL_OFFSET) * sampleRate), Math.round(TONAL_WINDOW * sampleRate));
  const binHz = sampleRate / FFT_SIZE;
  const low = Math.ceil(TONAL_BAND[0] / binHz);
  const high = Math.floor(TONAL_BAND[1] / binHz);
  let total = 0;
  for (let k = low; k <= high; k += 1) total += power[k] ?? 0;
  if (total <= 0) return 0;
  const used = new Uint8Array(power.length);
  let peaks = 0;
  for (let p = 0; p < TONAL_PEAKS; p += 1) {
    let best = -1;
    for (let k = low; k <= high; k += 1) if (!used[k] && (best < 0 || (power[k] ?? 0) > (power[best] ?? 0))) best = k;
    if (best < 0) break;
    const from = Math.max(low, Math.floor(best * (1 - TONAL_PEAK_WIDTH)));
    const to = Math.min(high, Math.ceil(best * (1 + TONAL_PEAK_WIDTH)));
    for (let k = from; k <= to; k += 1) {
      if (!used[k]) peaks += power[k] ?? 0;
      used[k] = 1;
    }
  }
  return peaks / total;
}

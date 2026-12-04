/**
 * Mezcla del sonido sintetizado: bus seco y bus de reverberación (convolución
 * con un impulso generado, sin archivos), compresor, limitador y volumen.
 *
 *   voces → seco ─────────────────────┐
 *   voces → envío → convolución → retorno ─┴→ compresor → realce → limitador → recorte suave → volumen → salida
 *
 * El limitador y el recorte suave garantizan que la salida no pasa de ±1
 * aunque se junten muchos golpes; el volumen por defecto deja margen.
 */

import { parkMiller } from "@/lib/math";

/** Volumen general por defecto (tras el limitador). */
export const DEFAULT_VOLUME = 0.55;
/** Duración del impulso de la reverberación (s), tiempo de caída a -60 dB (s) y semilla. */
const IMPULSE_SECONDS = 3.4;
const IMPULSE_RT60 = 2.7;
const IMPULSE_SEED = 9029;
/** Reflexiones tempranas del impulso: retardo (s) y nivel. */
const EARLY_REFLECTIONS: readonly (readonly [number, number])[] = [
  [0.011, 0.5],
  [0.019, 0.38],
  [0.031, 0.3],
  [0.047, 0.24],
  [0.063, 0.18],
];
/** Nivel del retorno de la reverberación. */
export const REVERB_RETURN = 0.55;
/** Compresor de la mezcla: une las capas sin aplastar los golpes. */
const COMPRESSOR = { threshold: -18, knee: 8, ratio: 2.5, attack: 0.012, release: 0.3 } as const;
/** Ganancia tras el compresor. */
const MAKEUP_GAIN = 0.7;
/** Tono general: estante de graves (cuerpo), presencia en medios y estante de agudos (menos brillo), en Hz y dB. */
const TONE = { bodyHz: 140, bodyDb: 1, presenceHz: 800, presenceDb: 4, airHz: 2500, airDb: -4 } as const;
/** Limitador: compresor muy rápido y de razón alta justo por debajo de 0 dBFS. */
const LIMITER = { threshold: -1.5, knee: 0, ratio: 20, attack: 0.001, release: 0.12 } as const;

export interface Mixer {
  /** Entrada seca (directa al compresor). */
  readonly dry: GainNode;
  /** Envío a la reverberación. */
  readonly reverb: GainNode;
  /** Volumen general. */
  readonly volume: GainNode;
  /** Retorno de la reverberación (el silencio dramático lo baja y el encaje final lo restituye). */
  readonly reverbReturn: GainNode;
  dispose(): void;
}

/** Impulso estéreo generado: reflexiones tempranas y cola de ruido que cae y se oscurece. */
export function createImpulse(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.round(IMPULSE_SECONDS * rate);
  const buffer = context.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    const random = parkMiller(IMPULSE_SEED + channel * 7919);
    let low = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / rate;
      // Caída exponencial: -60 dB en IMPULSE_RT60 segundos.
      const decay = Math.pow(10, (-3 * t) / IMPULSE_RT60);
      // La cola se oscurece: el filtro de un polo cierra con el tiempo.
      const k = 0.85 - 0.7 * Math.min(1, t / IMPULSE_SECONDS);
      low += k * (random() * 2 - 1 - low);
      // Entrada suave para que la cola no tape el ataque del golpe.
      const onset = Math.min(1, t / 0.02);
      data[i] = low * decay * onset;
    }
    for (const [delay, level] of EARLY_REFLECTIONS) {
      const index = Math.round((delay + channel * 0.003) * rate);
      if (index < length) data[index] = (data[index] ?? 0) + level * (channel === 0 ? 1 : -1);
    }
  }
  return buffer;
}

/** Curva de recorte suave (tangente hiperbólica normalizada). */
export function softClipCurve(drive: number, size = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(size * 4));
  const k = 1 + drive * 8;
  const norm = Math.tanh(k);
  for (let i = 0; i < size; i += 1) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

export function createMixer(context: BaseAudioContext, volumeLevel: number = DEFAULT_VOLUME): Mixer {
  const dry = context.createGain();
  const send = context.createGain();
  const convolver = context.createConvolver();
  convolver.buffer = createImpulse(context);
  const wet = context.createGain();
  wet.gain.value = REVERB_RETURN;

  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = COMPRESSOR.threshold;
  compressor.knee.value = COMPRESSOR.knee;
  compressor.ratio.value = COMPRESSOR.ratio;
  compressor.attack.value = COMPRESSOR.attack;
  compressor.release.value = COMPRESSOR.release;
  const makeup = context.createGain();
  makeup.gain.value = MAKEUP_GAIN;
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = LIMITER.threshold;
  limiter.knee.value = LIMITER.knee;
  limiter.ratio.value = LIMITER.ratio;
  limiter.attack.value = LIMITER.attack;
  limiter.release.value = LIMITER.release;
  const clip = context.createWaveShaper();
  clip.curve = softClipCurve(0.05);
  const volume = context.createGain();
  volume.gain.value = volumeLevel;

  // Tono general: más cuerpo en graves y menos energía por encima de 2,5 kHz.
  const body = context.createBiquadFilter();
  body.type = "lowshelf";
  body.frequency.value = TONE.bodyHz;
  body.gain.value = TONE.bodyDb;
  const air = context.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = TONE.airHz;
  air.gain.value = TONE.airDb;
  // Presencia en medios: lo que da un altavoz de teléfono.
  const presence = context.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = TONE.presenceHz;
  presence.Q.value = 0.7;
  presence.gain.value = TONE.presenceDb;

  send.connect(convolver);
  convolver.connect(wet);
  dry.connect(body);
  wet.connect(body);
  body.connect(presence);
  presence.connect(air);
  air.connect(compressor);
  compressor.connect(makeup);
  makeup.connect(limiter);
  limiter.connect(clip);
  clip.connect(volume);
  volume.connect(context.destination);

  return {
    dry,
    reverb: send,
    reverbReturn: wet,
    volume,
    dispose() {
      for (const node of [dry, send, convolver, wet, body, presence, air, compressor, makeup, limiter, clip, volume]) node.disconnect();
    },
  };
}

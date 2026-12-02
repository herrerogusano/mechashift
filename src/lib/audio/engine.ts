/**
 * Sonido sintetizado con Web Audio, sin archivos de audio.
 *
 * Desactivado por defecto. El `AudioContext` se crea la primera vez que se
 * activa el sonido, dentro del gesto del usuario que lo activa (clic o tecla
 * M), como piden las políticas de reproducción automática de los navegadores.
 * Al desactivarlo se suspende y se cortan los sonidos programados.
 */

import { parkMiller } from "@/lib/math";

import type { CueKind, SoundCue } from "./cues";

/** Volumen general. */
const MASTER_GAIN = 0.32;
/** Margen antes del primer sonido programado, en segundos. */
const SCHEDULE_LEAD = 0.02;
/** Duración y semilla del ruido blanco compartido por las voces. */
const NOISE_SECONDS = 1;
const NOISE_SEED = 7331;

export type AudioContextFactory = () => AudioContext;

const defaultFactory: AudioContextFactory = () => new AudioContext();

interface Voice {
  stop(): void;
}

export class SoundEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabledFlag = false;
  /** Sonidos de la transformación en curso (se cortan si se invierte o se apaga). */
  private scheduled: Voice[] = [];

  constructor(private readonly createContext: AudioContextFactory = defaultFactory) {}

  get enabled(): boolean {
    return this.enabledFlag;
  }

  /** `true` si ya existe el `AudioContext` (solo tras activar el sonido alguna vez). */
  get hasContext(): boolean {
    return this.context !== null;
  }

  /**
   * Activa o desactiva el sonido. Al activarlo por primera vez crea el
   * `AudioContext`; debe llamarse desde el manejador del gesto del usuario.
   */
  setEnabled(enabled: boolean): void {
    this.enabledFlag = enabled;
    if (enabled) {
      const context = this.ensureContext();
      if (context.state !== "running") void context.resume();
      return;
    }
    this.stopScheduled();
    if (this.context && this.context.state === "running") void this.context.suspend();
  }

  /** Programa una partitura que sustituye a la anterior (transformación y vuelta). */
  playSequence(cues: readonly SoundCue[]): void {
    this.stopScheduled();
    this.scheduled = this.schedule(cues);
  }

  /** Programa sonidos sueltos sin cortar la partitura en curso (cambio de acabado). */
  playOneShot(cues: readonly SoundCue[]): void {
    this.schedule(cues);
  }

  /** Corta los sonidos de la partitura en curso. */
  stopScheduled(): void {
    for (const voice of this.scheduled) voice.stop();
    this.scheduled = [];
  }

  dispose(): void {
    this.stopScheduled();
    const context = this.context;
    this.context = null;
    this.master = null;
    this.noise = null;
    if (context) void context.close();
  }

  private ensureContext(): AudioContext {
    if (this.context) return this.context;
    const context = this.createContext();
    const master = context.createGain();
    master.gain.value = MASTER_GAIN;
    master.connect(context.destination);
    this.context = context;
    this.master = master;
    return context;
  }

  private schedule(cues: readonly SoundCue[]): Voice[] {
    const context = this.context;
    const master = this.master;
    if (!this.enabledFlag || !context || !master) return [];
    const start = context.currentTime + SCHEDULE_LEAD;
    return cues.flatMap((cue) => VOICES[cue.kind](context, master, this.noiseBuffer(context), start + cue.at, cue.pitch));
  }

  private noiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const length = Math.round(context.sampleRate * NOISE_SECONDS);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    const rnd = parkMiller(NOISE_SEED);
    for (let i = 0; i < length; i += 1) data[i] = rnd() * 2 - 1;
    this.noise = buffer;
    return buffer;
  }
}

type VoiceFactory = (context: AudioContext, out: AudioNode, noise: AudioBuffer, at: number, pitch: number) => Voice[];

/** Envolvente: sube en `attack` hasta `peak` y cae exponencialmente hasta `at + duration`. */
function envelope(context: AudioContext, out: AudioNode, at: number, peak: number, attack: number, duration: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  gain.connect(out);
  return gain;
}

function stopper(source: AudioScheduledSourceNode): Voice {
  return {
    stop() {
      try {
        source.stop();
      } catch {
        // Ya estaba parado.
      }
    },
  };
}

function tone(
  context: AudioContext,
  out: AudioNode,
  options: { type: OscillatorType; from: number; to: number; at: number; duration: number; peak: number; attack?: number },
): Voice {
  const osc = context.createOscillator();
  osc.type = options.type;
  osc.frequency.setValueAtTime(options.from, options.at);
  osc.frequency.exponentialRampToValueAtTime(options.to, options.at + options.duration);
  osc.connect(envelope(context, out, options.at, options.peak, options.attack ?? 0.01, options.duration));
  osc.start(options.at);
  osc.stop(options.at + options.duration + 0.05);
  return stopper(osc);
}

function noiseBurst(
  context: AudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  options: { filter: BiquadFilterType; from: number; to: number; q: number; at: number; duration: number; peak: number; attack?: number },
): Voice {
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = options.filter;
  filter.Q.value = options.q;
  filter.frequency.setValueAtTime(options.from, options.at);
  filter.frequency.exponentialRampToValueAtTime(options.to, options.at + options.duration);
  source.connect(filter);
  filter.connect(envelope(context, out, options.at, options.peak, options.attack ?? 0.01, options.duration));
  source.start(options.at);
  source.stop(options.at + options.duration + 0.05);
  return stopper(source);
}

const VOICES: Readonly<Record<CueKind, VoiceFactory>> = {
  // Barrido de aire mientras la cámara arranca.
  whoosh: (context, out, noise, at) => [
    noiseBurst(context, out, noise, { filter: "bandpass", from: 300, to: 2400, q: 0.9, at, duration: 0.7, peak: 0.35, attack: 0.25 }),
  ],
  // Servo: zumbido que sube de tono y un chasquido mecánico.
  servo: (context, out, noise, at, pitch) => [
    tone(context, out, { type: "sawtooth", from: 150 * pitch, to: 340 * pitch, at, duration: 0.16, peak: 0.12 }),
    noiseBurst(context, out, noise, { filter: "highpass", from: 2500, to: 4200, q: 0.7, at, duration: 0.06, peak: 0.18 }),
  ],
  // Ojos: tono limpio que sube al encenderse.
  eyes: (context, out, _noise, at) => [
    tone(context, out, { type: "sine", from: 420, to: 980, at, duration: 0.45, peak: 0.2, attack: 0.08 }),
    tone(context, out, { type: "triangle", from: 840, to: 1960, at: at + 0.02, duration: 0.4, peak: 0.06, attack: 0.08 }),
  ],
  // Encaje: golpe grave y chapa metálica.
  lock: (context, out, noise, at) => [
    tone(context, out, { type: "sine", from: 110, to: 38, at, duration: 0.45, peak: 0.7, attack: 0.005 }),
    tone(context, out, { type: "square", from: 1250, to: 900, at, duration: 0.18, peak: 0.08, attack: 0.002 }),
    noiseBurst(context, out, noise, { filter: "bandpass", from: 1800, to: 700, q: 1.2, at, duration: 0.3, peak: 0.4, attack: 0.002 }),
  ],
  // Aterrizaje del vehículo: golpe grave más corto.
  land: (context, out, noise, at) => [
    tone(context, out, { type: "sine", from: 90, to: 42, at, duration: 0.3, peak: 0.5, attack: 0.005 }),
    noiseBurst(context, out, noise, { filter: "lowpass", from: 900, to: 200, q: 0.8, at, duration: 0.22, peak: 0.25, attack: 0.003 }),
  ],
  // Cambio de acabado: dos notas cortas.
  finish: (context, out, _noise, at) => [
    tone(context, out, { type: "triangle", from: 660, to: 660, at, duration: 0.09, peak: 0.16 }),
    tone(context, out, { type: "triangle", from: 990, to: 990, at: at + 0.08, duration: 0.12, peak: 0.14 }),
  ],
};

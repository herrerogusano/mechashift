/**
 * Voces del sonido sintetizado (Web Audio, sin archivos), con diseño de tráiler
 * cinematográfico sobre el ritmo épico. Estructura común a todos los acabados,
 * con el color de cada uno (`timbre.ts`):
 *
 * - Arranque (`launch`): sub-golpe de 50 a 30 Hz que se nota en el pecho,
 *   estruendo metálico ancho (ruido en bandas inarmónicas, a los dos lados) y
 *   las texturas pesadas de la paleta durante el tramo rápido.
 * - Movimiento de las piezas (`servo`): mecanismos pesados en capas (placas de
 *   acero que se deslizan, hidráulica, las texturas de la paleta) y microgolpes
 *   aleatorios con semilla (cerrojos y engranajes grandes) en la posición
 *   estéreo de cada grupo de piezas.
 * - Encaje de cada grupo (`clank`) y asentamiento (`settle`): impactos, no
 *   notas: transitorio de ruido duro, cuerpo grave corto con caída de tono y un
 *   «clunk» de medios con resonancias inarmónicas muy amortiguadas, con
 *   variación por pieza y más grave y fuerte cuanto más pesado el grupo.
 * - Cámara lenta (`rise`): subida tensa con ruido filtrado ascendente, un tono
 *   grave que se tensa y la reverberación creciendo; el resto baja.
 * - Ojos (`eyes`): encendido oscuro y grave, sin pitido.
 * - Silencio dramático (`hush`): todo baja a casi silencio justo antes del encaje.
 * - Encaje final (`impact`): «braam» grave, ancho y saturado, sub-golpe, choque
 *   metálico y cola de reverberación larga.
 *
 * Nada imita sonidos característicos de ninguna franquicia: no hay ráfagas de
 * chasquidos ascendentes; los microgolpes caen en instantes y registros
 * aleatorios (con semilla), sin formar escalas ni arpegios.
 *
 * Todo se programa en la hora de audio `when` que recibe la voz. Funciona en un
 * `AudioContext` (en vivo) y en un `OfflineAudioContext` (grabaciones).
 */

import { parkMiller, textRandom } from "@/lib/math";

import type { SoundEvent } from "./cues";
import { REVERB_RETURN, softClipCurve } from "./mixer";
import type { HitMaterial, MotionLayer, SoundPalette } from "./timbre";

/** Valor mínimo de las rampas exponenciales (no admiten 0). */
const SILENT = 0.0001;
/** Margen tras el final de una envolvente antes de parar la fuente, en segundos. */
const STOP_MARGIN = 0.05;
/** Semillas y duraciones de los búferes generados. */
const NOISE_SEED = 7331;
const CLICKS_SEED = 2203;
const CRACKLE_SEED = 911;
const NOISE_SECONDS = 2;
const CLICKS_SECONDS = 1;
/** Dientes por segundo del búfer de chasquidos a velocidad 1 (el engranaje lo reproduce más lento). */
const CLICKS_PER_SECOND = 20;
/** Chispazos por segundo del crepitar del fuego. */
const CRACKLES_PER_SECOND = 26;
/** Capa armónica de los golpes graves (diente de sierra con paso bajo): nivel y corte. */
const HARMONIC_LEVEL = 0.45;
const HARMONIC_CUTOFF = 1000;
/** Nivel residual durante el silencio dramático y rampa de entrada en él, en segundos. */
const HUSH_LEVEL = 0.02;
const HUSH_FADE = 0.04;
/** Nivel del gruñido de medios del «braam», respecto a la pila. */
const BRAAM_GROWL = 1.5;

/*
 * Jerarquía de la mezcla (picos antes del compresor): el movimiento queda claramente por
 * debajo de los encajes; la subida crece hasta el silencio; el arranque y el «braam» son lo
 * más fuerte.
 */
const LEVEL = {
  launchSub: 0.4,
  launchCrash: 1.6,
  launchPunch: 1.8,
  motion: 0.7,
  slide: 0.02,
  hydraulic: 0.015,
  micro: 0.15,
  lock: 0.6,
  riseNoise: 0.22,
  riseTone: 0.2,
  riseSub: 0.16,
  eyes: 0.2,
  braamSub: 0.65,
  braamKick: 0.8,
  braam: 0.6,
  braamCrash: 1,
} as const;

/** Búferes generados que comparten las voces. */
export interface VoiceBuffers {
  readonly noise: AudioBuffer;
  /** Tren de chasquidos graves (engranaje, trinquete y cadena, según la velocidad y el filtro). */
  readonly clicks: AudioBuffer;
  /** Crepitar: impulsos dispersos de nivel variable. */
  readonly crackle: AudioBuffer;
}

/** Lo que necesita una voz para sonar. */
export interface VoiceTarget {
  readonly context: BaseAudioContext;
  /** Bus seco del cambio en curso. */
  readonly dry: GainNode;
  /** Envío a la reverberación del cambio en curso. */
  readonly reverb: GainNode;
  /** Retorno de la reverberación de la mezcla (el silencio dramático lo baja). */
  readonly reverbReturn: GainNode;
  readonly buffers: VoiceBuffers;
  readonly palette: SoundPalette;
  /** Recoge las fuentes que se crean (para poder pararlas). */
  readonly sources: AudioScheduledSourceNode[];
}

export function createVoiceBuffers(context: BaseAudioContext): VoiceBuffers {
  const rate = context.sampleRate;
  const noise = context.createBuffer(1, Math.round(NOISE_SECONDS * rate), rate);
  const random = parkMiller(NOISE_SEED);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = random() * 2 - 1;

  // Chasquidos: cada diente es un golpe corto y grave (un seno amortiguado de 180–320 Hz con algo de ruido).
  const clicks = context.createBuffer(1, Math.round(CLICKS_SECONDS * rate), rate);
  const clickData = clicks.getChannelData(0);
  const jitter = parkMiller(CLICKS_SEED);
  const teeth = Math.round(CLICKS_SECONDS * CLICKS_PER_SECOND);
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const start = Math.round(((tooth + (jitter() - 0.5) * 0.3) / CLICKS_PER_SECOND) * rate);
    const level = 0.6 + 0.4 * jitter();
    const tone = 180 + 140 * jitter();
    const length = Math.round(0.03 * rate);
    for (let i = 0; i < length && start + i < clickData.length; i += 1) {
      if (start + i < 0) continue;
      const t = i / rate;
      const env = Math.exp(-t / 0.006);
      clickData[start + i] = (clickData[start + i] ?? 0) + level * env * (Math.sin(2 * Math.PI * tone * t) * 0.6 + (jitter() * 2 - 1) * 0.4);
    }
  }

  // Crepitar: impulsos sueltos a intervalos aleatorios, con nivel muy variable.
  const crackle = context.createBuffer(1, Math.round(NOISE_SECONDS * rate), rate);
  const crackleData = crackle.getChannelData(0);
  const sparks = parkMiller(CRACKLE_SEED);
  let at = 0;
  while (at < crackleData.length) {
    at += Math.round((-Math.log(1 - sparks() * 0.999) / CRACKLES_PER_SECOND) * rate);
    const level = Math.pow(sparks(), 2);
    const length = Math.round((0.002 + 0.006 * sparks()) * rate);
    for (let i = 0; i < length && at + i < crackleData.length; i += 1) {
      crackleData[at + i] = level * Math.exp(-i / (length / 3)) * (sparks() * 2 - 1);
    }
  }
  return { noise, clicks, crackle };
}

/* Ayudas de construcción. */

/**
 * Entrada de una voz: paso bajo de la paleta, posición estéreo, bus seco y
 * envío a la sala (`send` × la sala de la paleta). Devuelve también la
 * ganancia del envío, para poder automatizarla (la subida la hace crecer).
 */
function route(target: VoiceTarget, pan: number, send: number): { input: GainNode; send: GainNode } {
  const { context, palette } = target;
  const input = context.createGain();
  const tone = context.createBiquadFilter();
  tone.type = "lowpass";
  tone.frequency.value = palette.cutoff;
  tone.Q.value = 0.5;
  const panner = context.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  input.connect(tone);
  tone.connect(panner);
  panner.connect(target.dry);
  const sendGain = context.createGain();
  sendGain.gain.value = send * palette.room;
  panner.connect(sendGain);
  sendGain.connect(target.reverb);
  return { input, send: sendGain };
}

function output(target: VoiceTarget, pan: number, send: number): GainNode {
  return route(target, pan, send).input;
}

/** Envolvente ataque-caída: sube a `peak` en `attack` y cae a silencio en `decay`. */
function attackDecay(param: AudioParam, when: number, attack: number, peak: number, decay: number): void {
  param.setValueAtTime(SILENT, when);
  param.exponentialRampToValueAtTime(Math.max(SILENT, peak), when + attack);
  param.exponentialRampToValueAtTime(SILENT, when + attack + decay);
}

/** Envolvente ataque-sostén-salida, de `when` a `end`. */
function attackHoldRelease(param: AudioParam, when: number, end: number, attack: number, peak: number, release: number): void {
  const top = Math.max(SILENT, peak);
  const releaseAt = Math.max(when + attack, end - release);
  param.setValueAtTime(SILENT, when);
  param.exponentialRampToValueAtTime(top, when + attack);
  param.setValueAtTime(top, releaseAt);
  param.exponentialRampToValueAtTime(SILENT, Math.max(releaseAt + 0.01, end));
}

function oscillator(target: VoiceTarget, type: OscillatorType, frequency: number, when: number, end: number): OscillatorNode {
  const osc = target.context.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, when);
  osc.start(when);
  osc.stop(end + STOP_MARGIN);
  target.sources.push(osc);
  return osc;
}

function bufferSource(target: VoiceTarget, buffer: AudioBuffer, when: number, end: number, offset = 0): AudioBufferSourceNode {
  const source = target.context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start(when, offset % buffer.duration);
  source.stop(end + STOP_MARGIN);
  target.sources.push(source);
  return source;
}

function filter(target: VoiceTarget, type: BiquadFilterType, frequency: number, q: number, when: number): BiquadFilterNode {
  const node = target.context.createBiquadFilter();
  node.type = type;
  node.Q.value = q;
  node.frequency.setValueAtTime(frequency, when);
  return node;
}

function gain(target: VoiceTarget, value = 1): GainNode {
  const node = target.context.createGain();
  node.gain.value = value;
  return node;
}

/** Saturación suave con la curva de la cantidad dada. */
function drive(target: VoiceTarget, amount: number): WaveShaperNode {
  const shaper = target.context.createWaveShaper();
  shaper.curve = softClipCurve(amount);
  shaper.oversample = "2x";
  return shaper;
}

/** Modulación de amplitud: un oscilador lento que mueve `param` alrededor de su valor. */
function wobble(target: VoiceTarget, param: AudioParam, when: number, end: number, rate: number, depth: number, type: OscillatorType = "sine"): OscillatorNode {
  const lfo = oscillator(target, type, rate, when, end);
  const amount = gain(target, depth);
  lfo.connect(amount);
  amount.connect(param);
  return lfo;
}

/**
 * Golpe grave con caída de tono. Lleva una capa en diente de sierra con paso
 * bajo, más corta: sus armónicos medios hacen que se oiga en un teléfono.
 */
function thump(
  target: VoiceTarget,
  out: AudioNode,
  when: number,
  from: number,
  to: number,
  drop: number,
  peak: number,
  decay: number,
  harmonics = true,
): void {
  const end = when + decay + 0.01;
  const osc = oscillator(target, "sine", from, when, end);
  osc.frequency.exponentialRampToValueAtTime(to, when + drop);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, 0.003, peak, decay);
  osc.connect(amp);
  amp.connect(out);
  if (!harmonics) return;
  const harmonic = oscillator(target, "sawtooth", from, when, end);
  harmonic.frequency.exponentialRampToValueAtTime(to, when + drop);
  const harmonicLow = filter(target, "lowpass", HARMONIC_CUTOFF, 0.7, when);
  const harmonicAmp = gain(target, 0);
  attackDecay(harmonicAmp.gain, when, 0.003, peak * HARMONIC_LEVEL, decay * 0.6);
  harmonic.connect(harmonicLow);
  harmonicLow.connect(harmonicAmp);
  harmonicAmp.connect(out);
}

/** Ráfaga de ruido filtrado. */
function noiseBurst(
  target: VoiceTarget,
  out: AudioNode,
  when: number,
  options: { type: BiquadFilterType; from: number; to: number; q: number; attack: number; peak: number; decay: number; offset?: number },
): void {
  const end = when + options.attack + options.decay;
  const source = bufferSource(target, target.buffers.noise, when, end, options.offset ?? 0);
  const band = filter(target, options.type, options.from, options.q, when);
  band.frequency.exponentialRampToValueAtTime(Math.max(20, options.to), end);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, options.attack, options.peak, options.decay);
  source.connect(band);
  band.connect(amp);
  amp.connect(out);
}

/** Generador con semilla a partir del id de un suceso y una sal. */
function seeded(id: string, salt: number): () => number {
  return textRandom(`${salt}:${id}`);
}

/**
 * Estruendo metálico: ruido en varias bandas estrechas a frecuencias
 * inarmónicas con semilla (no forma acorde ni nota), con caída corta y algo de
 * saturación. `decay` largo para los choques grandes.
 */
function metalCrash(target: VoiceTarget, out: AudioNode, when: number, random: () => number, peak: number, decay: number, bands: readonly [number, number], q: number): void {
  const end = when + decay + 0.02;
  const source = bufferSource(target, target.buffers.noise, when, end, random() * NOISE_SECONDS);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, 0.002, peak, decay);
  amp.connect(out);
  const [low, high] = bands;
  for (let i = 0; i < 4; i += 1) {
    const frequency = low * Math.pow(high / low, (i + random()) / 4);
    const band = filter(target, "bandpass", frequency, q, when);
    band.frequency.exponentialRampToValueAtTime(frequency * (0.75 + 0.1 * random()), end);
    const bandAmp = gain(target, 0.9 - i * 0.15);
    source.connect(band);
    band.connect(bandAmp);
    bandAmp.connect(amp);
  }
}

/* Material del golpe. */

interface MaterialSpec {
  /** Centro del transitorio de ruido, en Hz. */
  readonly transient: number;
  /** Cuerpo grave (Hz) de un grupo de peso 1. */
  readonly body: number;
  /** Banda del «clunk» de medios, en Hz. */
  readonly clunk: readonly [number, number];
  /** Resonancia de las bandas del clunk (más alta, más metálica; siempre muy amortiguada). */
  readonly q: number;
  /** Caída del clunk, en segundos (por debajo de 0,25). */
  readonly decay: number;
  /** Saturación del golpe. */
  readonly grit: number;
}

const MATERIALS: Readonly<Record<HitMaterial, MaterialSpec>> = {
  wood: { transient: 1300, body: 100, clunk: [360, 900], q: 1.8, decay: 0.07, grit: 0.1 },
  steel: { transient: 2400, body: 68, clunk: [700, 2100], q: 5, decay: 0.22, grit: 0.3 },
  cartoon: { transient: 1700, body: 85, clunk: [380, 1000], q: 1.4, decay: 0.06, grit: 0.75 },
  synth: { transient: 1000, body: 60, clunk: [450, 1700], q: 6, decay: 0.13, grit: 0.5 },
  plastic: { transient: 1100, body: 110, clunk: [520, 1700], q: 1.6, decay: 0.06, grit: 0.05 },
  iron: { transient: 1900, body: 55, clunk: [330, 1100], q: 4, decay: 0.2, grit: 0.8 },
  rock: { transient: 800, body: 46, clunk: [340, 800], q: 1.2, decay: 0.16, grit: 0.6 },
};

/**
 * Banda del estruendo del arranque y del choque del encaje final: la del clunk
 * del material, algo más ancha, para que también lleven el color del acabado.
 */
function crashBand(target: VoiceTarget): readonly [number, number] {
  const [low, high] = MATERIALS[target.palette.hit].clunk;
  return [low * 0.8, high * 1.4];
}

/**
 * Impacto del material de la paleta: transitorio de ruido muy corto, cuerpo
 * grave con caída de tono y clunk de medios muy amortiguado, saturados. `mass`
 * (0–2,5) lo hace más grave, más fuerte y más largo (ley de masa); `random`
 * varía el cuerpo, los filtros y el nivel en cada golpe.
 */
function impactHit(target: VoiceTarget, out: AudioNode, when: number, mass: number, random: () => number): void {
  const spec = MATERIALS[target.palette.hit];
  const p = target.palette.pitch;
  const m = Math.max(0.15, mass);
  const level = Math.min(1.6, 0.35 + 0.5 * m) * (0.85 + 0.3 * random());
  const shaper = drive(target, spec.grit);
  const bus = gain(target, 1);
  bus.connect(shaper);
  shaper.connect(out);
  // Transitorio duro.
  noiseBurst(target, bus, when, {
    type: "bandpass",
    from: spec.transient * (0.85 + 0.3 * random()),
    to: spec.transient * 0.6,
    q: 1.2,
    attack: 0.0007,
    peak: 0.55 * level,
    decay: 0.012,
    offset: random() * NOISE_SECONDS,
  });
  // Cuerpo grave corto: más grave cuanto más masa. Sin capa armónica (sería una serie afinada):
  // para el altavoz de un teléfono, un golpe sordo de ruido grave lo acompaña en medios-graves.
  const body = (spec.body * p * (0.85 + 0.3 * random())) / (0.7 + 0.3 * Math.min(2, m));
  // Fuera de la saturación: saturar un seno con caída de tono genera armónicos que suenan a nota.
  // El cuerpo empieza como mucho en 250 Hz: por encima, su caída de tono se oye como una nota en los medios.
  thump(target, out, when, Math.min(250, body * 1.9), body, 0.05 + 0.02 * m, 0.7 * level, 0.1 + 0.08 * m, false);
  noiseBurst(target, bus, when, {
    type: "lowpass",
    from: 260,
    to: 120,
    q: 0.8,
    attack: 0.002,
    peak: 0.5 * level,
    decay: 0.07 + 0.05 * Math.min(2, m),
    offset: random() * NOISE_SECONDS,
  });
  // Clunk metálico de medios.
  metalCrash(target, bus, when, random, 0.8 * level, spec.decay * (0.8 + 0.2 * Math.min(2, m)), spec.clunk, spec.q);
  if (target.palette.hit === "rock") {
    const crackle = bufferSource(target, target.buffers.crackle, when, when + 0.3, random() * NOISE_SECONDS);
    const crackleBand = filter(target, "bandpass", 900, 0.8, when);
    const crackleAmp = gain(target, 0);
    attackDecay(crackleAmp.gain, when, 0.004, 0.6 * level, 0.25);
    crackle.connect(crackleBand);
    crackleBand.connect(crackleAmp);
    crackleAmp.connect(bus);
  }
}

/* Texturas del movimiento. */

/** Una capa del movimiento de las piezas entre `when` y `when + duration`. */
function motionLayer(target: VoiceTarget, out: AudioNode, layer: MotionLayer, when: number, duration: number, forward: boolean, level: number, offset: number): void {
  const p = target.palette.pitch;
  const end = when + duration;
  const peak = layer.level * level;
  const fadeOut = Math.min(0.25, duration * 0.4);
  const amp = gain(target, 0);
  attackHoldRelease(amp.gain, when, end, Math.min(0.12, duration * 0.3), peak, fadeOut);
  amp.connect(out);
  // En la ida el registro sube un poco (esfuerzo); en la vuelta baja.
  const [rise, settle] = forward ? [1.2, 1.1] : [0.85, 0.8];
  switch (layer.kind) {
    case "hydraulic": {
      const low = filter(target, "lowpass", 380 * p, 1.4, when);
      low.frequency.exponentialRampToValueAtTime(950 * p, when + duration * 0.5);
      low.frequency.exponentialRampToValueAtTime(480 * p, end);
      for (const detune of [-7, 7]) {
        const osc = oscillator(target, "sawtooth", 62 * p, when, end);
        osc.detune.setValueAtTime(detune, when);
        osc.frequency.exponentialRampToValueAtTime(62 * p * rise, when + duration * 0.6);
        osc.frequency.exponentialRampToValueAtTime(62 * p * settle, end);
        osc.connect(low);
      }
      const hiss = bufferSource(target, target.buffers.noise, when, end, offset);
      const hissBand = filter(target, "lowpass", 800, 0.7, when);
      const hissAmp = gain(target, 0.5);
      hiss.connect(hissBand);
      hissBand.connect(hissAmp);
      hissAmp.connect(low);
      low.connect(amp);
      return;
    }
    case "motor": {
      const low = filter(target, "lowpass", 750 * p, 1.2, when);
      for (const [harmonic, mix] of [
        [1, 1],
        [1.5, 0.5],
        [2, 0.6],
        [3, 0.25],
      ] as const) {
        const osc = oscillator(target, harmonic === 1.5 ? "sine" : "sawtooth", 55 * p * harmonic, when, end);
        osc.frequency.exponentialRampToValueAtTime(55 * p * harmonic * rise, when + duration * 0.45);
        osc.frequency.exponentialRampToValueAtTime(55 * p * harmonic * settle, end);
        const oscAmp = gain(target, mix * 0.5);
        osc.connect(oscAmp);
        oscAmp.connect(low);
      }
      const shaker = gain(target, 1);
      wobble(target, shaker.gain, when, end, 6, 0.18);
      low.connect(shaker);
      shaker.connect(amp);
      return;
    }
    case "scrape": {
      const source = bufferSource(target, target.buffers.noise, when, end, offset);
      const band = filter(target, "bandpass", 330 * p, 7, when);
      band.frequency.exponentialRampToValueAtTime(470 * p * rise, end);
      const grind = gain(target, 0.7);
      wobble(target, grind.gain, when, end, 7, 0.4, "triangle");
      source.connect(band);
      band.connect(grind);
      grind.connect(amp);
      return;
    }
    case "air": {
      const source = bufferSource(target, target.buffers.noise, when, end, offset);
      const low = filter(target, "lowpass", 280, 0.9, when);
      low.frequency.exponentialRampToValueAtTime(900, when + duration * 0.45);
      low.frequency.exponentialRampToValueAtTime(320, end);
      source.connect(low);
      low.connect(amp);
      return;
    }
    case "gears":
    case "ratchet":
    case "chain": {
      // Ritmo constante (sin acelerar): engranaje grande y lento, trinquete de juguete o cadena irregular.
      const source = bufferSource(target, target.buffers.clicks, when, end, offset % 1);
      const [rate, center, q] = layer.kind === "gears" ? [0.35, 420, 1.2] : layer.kind === "ratchet" ? [0.6, 650, 2.5] : [0.5, 1050, 3];
      source.playbackRate.setValueAtTime(rate, when);
      const band = filter(target, "bandpass", center * p, q, when);
      source.connect(band);
      if (layer.kind === "chain") {
        const rattle = gain(target, 0.8);
        wobble(target, rattle.gain, when, end, 9.3, 0.5, "square");
        band.connect(rattle);
        rattle.connect(amp);
      } else {
        band.connect(amp);
      }
      return;
    }
    case "synth": {
      // Barrido de filtro analógico (resonante, de 300 Hz a 2,2 kHz) sobre dos sierras desafinadas.
      const sweep = filter(target, "lowpass", 300, 7, when);
      sweep.frequency.exponentialRampToValueAtTime(2200, when + duration * 0.5);
      sweep.frequency.exponentialRampToValueAtTime(420, end);
      for (const detune of [-9, 9]) {
        const osc = oscillator(target, "sawtooth", 110 * p, when, end);
        osc.detune.setValueAtTime(detune, when);
        osc.connect(sweep);
      }
      sweep.connect(amp);
      // Pulso grave: un cuadrado de 82 Hz que late a 8 por segundo.
      const pulse = oscillator(target, "square", 82 * p, when, end);
      const pulseLow = filter(target, "lowpass", 300, 1, when);
      const pulseAmp = gain(target, 0.25);
      wobble(target, pulseAmp.gain, when, end, 8, 0.25, "square");
      pulse.connect(pulseLow);
      pulseLow.connect(pulseAmp);
      pulseAmp.connect(amp);
      return;
    }
    case "pneumatic": {
      const source = bufferSource(target, target.buffers.noise, when, end, offset);
      const band = filter(target, "bandpass", 650, 1.3, when);
      band.frequency.exponentialRampToValueAtTime(480, end);
      source.connect(band);
      band.connect(amp);
      return;
    }
    case "fire": {
      // Rugido: ruido grave que respira, retumbo de fondo y crepitar.
      const roar = bufferSource(target, target.buffers.noise, when, end, offset);
      const roarLow = filter(target, "lowpass", 700, 0.8, when);
      roarLow.frequency.exponentialRampToValueAtTime(1300, when + duration * 0.5);
      const breath = gain(target, 0.7);
      wobble(target, breath.gain, when, end, 2.7, 0.3);
      roar.connect(roarLow);
      roarLow.connect(breath);
      breath.connect(amp);
      const rumble = oscillator(target, "sine", 36 * p, when, end);
      const rumbleAmp = gain(target, 0.25);
      rumble.connect(rumbleAmp);
      rumbleAmp.connect(amp);
      const crackle = bufferSource(target, target.buffers.crackle, when, end, offset);
      const crackleBand = filter(target, "bandpass", 1100, 0.7, when);
      const crackleAmp = gain(target, 1.2);
      crackle.connect(crackleBand);
      crackleBand.connect(crackleAmp);
      crackleAmp.connect(amp);
      return;
    }
  }
}

/**
 * Mecanismos pesados comunes a todos los acabados: placas de acero que se
 * deslizan (ruido de banda estrecha grave que se arrastra) e hidráulica potente.
 */
function heavyMechanics(target: VoiceTarget, out: AudioNode, when: number, duration: number, forward: boolean, level: number, random: () => number): void {
  const end = when + duration;
  const p = target.palette.pitch;
  // Placa que se desliza: dos bandas graves que se mueven en sentidos distintos.
  const slide = bufferSource(target, target.buffers.noise, when, end, random() * NOISE_SECONDS);
  const slideAmp = gain(target, 0);
  attackHoldRelease(slideAmp.gain, when, end, Math.min(0.08, duration * 0.3), LEVEL.slide * level, Math.min(0.2, duration * 0.4));
  for (const [from, to] of [
    [210, 320],
    [520, 380],
  ] as const) {
    const band = filter(target, "bandpass", from * p * (0.9 + 0.2 * random()), 5, when);
    band.frequency.exponentialRampToValueAtTime((forward ? to : from) * p, end);
    slide.connect(band);
    band.connect(slideAmp);
  }
  const grind = gain(target, 1);
  wobble(target, grind.gain, when, end, 4 + 4 * random(), 0.35, "triangle");
  slideAmp.connect(grind);
  grind.connect(out);
  motionLayer(target, out, { kind: "hydraulic", level: LEVEL.hydraulic }, when, duration, forward, level, random() * NOISE_SECONDS);
}

/**
 * Microgolpe del movimiento (cerrojo, diente de un engranaje grande, pieza que
 * topa): un golpe pequeño del material de la paleta. Cada uno es un suceso de
 * la partitura con su propio umbral (`cues.ts`), así que suena cuando el
 * progreso dibujado lo cruza, nunca programado por adelantado.
 */
function micro(target: VoiceTarget, event: SoundEvent, when: number): void {
  const random = seeded(event.id, 8);
  const out = output(target, event.pan, 0.25);
  const scale = gain(target, LEVEL.micro * event.intensity);
  scale.connect(out);
  impactHit(target, scale, when, event.weight * event.pitch, random);
}

/** Todas las capas de movimiento de la paleta. */
function paletteMotion(target: VoiceTarget, out: AudioNode, when: number, duration: number, forward: boolean, level: number, offset: number): void {
  for (const layer of target.palette.motion) motionLayer(target, out, layer, when, duration, forward, level, offset);
}

/* Voces de la partitura. */

function launch(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { palette } = target;
  const random = seeded(event.id, 1);
  const scale = palette.scale;
  // Sub-golpe en el pecho: de 50 a 30 Hz.
  const chest = output(target, 0, 0.9);
  thump(target, chest, when, 50 * palette.pitch, 30, 0.3, LEVEL.launchSub * scale * Math.min(1.1, palette.sub), 0.8);
  impactHit(target, chest, when, 1 * scale, random);
  // Pegada en medios del sub-golpe (lo que se oye en un teléfono): la misma caída de tono, saturada y
  // quedándose solo con la banda de 300 Hz a 1,2 kHz.
  const punch = oscillator(target, "sawtooth", 50 * Math.max(0.85, palette.pitch), when, when + 0.75);
  punch.frequency.exponentialRampToValueAtTime(30, when + 0.5);
  const punchDrive = drive(target, 0.8);
  const [punchLow, punchHigh] = crashBand(target);
  const punchBand = filter(target, "bandpass", Math.sqrt(punchLow * punchHigh), 0.6, when);
  const punchAmp = gain(target, 0);
  attackDecay(punchAmp.gain, when, 0.004, LEVEL.launchPunch * scale, 0.7);
  punch.connect(punchDrive);
  punchDrive.connect(punchBand);
  punchBand.connect(punchAmp);
  punchAmp.connect(chest);
  // Estruendo metálico ancho, a los dos lados, con su color.
  for (const side of [-0.75, 0.75]) {
    const wide = output(target, side, 0.8);
    metalCrash(target, wide, when + (side > 0 ? 0.011 : 0), random, LEVEL.launchCrash * scale, 1.3, crashBand(target), 4);
  }
  // Toneladas que empiezan a moverse: texturas de la paleta y mecanismos pesados en todo el tramo rápido.
  const beds = output(target, 0, 0.35);
  paletteMotion(target, beds, when + 0.05, event.duration, true, LEVEL.motion, random() * NOISE_SECONDS);
  heavyMechanics(target, beds, when + 0.05, event.duration, true, 0.4, random);
}

function pieces(target: VoiceTarget, event: SoundEvent, when: number): void {
  const random = seeded(event.id, 2);
  const duration = Math.max(0.25, event.duration);
  const level = (0.5 + 0.5 * event.weight) * event.intensity;
  const out = output(target, event.pan, 0.25);
  paletteMotion(target, out, when, duration, event.direction === 1, LEVEL.motion * level, random() * NOISE_SECONDS);
  heavyMechanics(target, out, when, duration, event.direction === 1, level, random);
}

function lock(target: VoiceTarget, event: SoundEvent, when: number, scale: number): void {
  const random = seeded(event.id, 3);
  const out = output(target, event.pan, 0.45);
  const amp = gain(target, LEVEL.lock * event.intensity);
  amp.connect(out);
  // Ley de masa: el grupo más pesado, más grave y más fuerte.
  impactHit(target, amp, when, scale * (0.6 + 1.2 * event.weight) * event.pitch, random);
}

function rise(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { palette } = target;
  const p = palette.pitch;
  const end = when + event.duration;
  const { input: out, send } = route(target, 0, 0.3);
  // La pila de reverberación crece con la subida.
  send.gain.setValueAtTime(0.3 * palette.room, when);
  send.gain.linearRampToValueAtTime(1.4 * Math.max(0.4, palette.room), end);
  // Ruido filtrado que sube.
  const noise = bufferSource(target, target.buffers.noise, when, end, 0.6);
  const band = filter(target, "bandpass", 250, 2.2, when);
  band.frequency.exponentialRampToValueAtTime(Math.min(3000, palette.cutoff * 1.1), end);
  const noiseAmp = gain(target, 0);
  noiseAmp.gain.setValueAtTime(SILENT, when);
  noiseAmp.gain.exponentialRampToValueAtTime(LEVEL.riseNoise * palette.scale, end - 0.02);
  noiseAmp.gain.linearRampToValueAtTime(0, end);
  noise.connect(band);
  band.connect(noiseAmp);
  noiseAmp.connect(out);
  // Tono grave que se tensa: dos sierras desafinadas que suben un tono, con trémolo que acelera.
  const low = filter(target, "lowpass", 220, 2.5, when);
  low.frequency.exponentialRampToValueAtTime(1100, end);
  const tension = gain(target, 1);
  const lfo = wobble(target, tension.gain, when, end, 3, 0.35);
  lfo.frequency.exponentialRampToValueAtTime(13, end);
  const toneAmp = gain(target, 0);
  toneAmp.gain.setValueAtTime(SILENT, when);
  toneAmp.gain.exponentialRampToValueAtTime(LEVEL.riseTone * palette.scale, end - 0.02);
  toneAmp.gain.linearRampToValueAtTime(0, end);
  for (const detune of [-14, 14]) {
    const osc = oscillator(target, "sawtooth", 49 * p, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(55 * p, end);
    osc.connect(low);
  }
  low.connect(tension);
  tension.connect(toneAmp);
  toneAmp.connect(out);
  // Sub-grave que crece.
  const sub = oscillator(target, "sine", 36 * p, when, end);
  sub.frequency.exponentialRampToValueAtTime(41 * p, end);
  const subAmp = gain(target, 0);
  attackHoldRelease(subAmp.gain, when, end, event.duration * 0.8, LEVEL.riseSub * palette.sub, 0.03);
  sub.connect(subAmp);
  subAmp.connect(out);
}

function eyes(target: VoiceTarget, event: SoundEvent, when: number): void {
  const p = target.palette.pitch;
  const end = when + Math.max(0.15, event.duration);
  const out = output(target, 0, 0.6);
  // Encendido oscuro: sierras graves que suben una octava a través de un filtro que se abre.
  const sweep = filter(target, "lowpass", 140, 6, when);
  sweep.frequency.exponentialRampToValueAtTime(1100, end);
  const amp = gain(target, 0);
  attackHoldRelease(amp.gain, when, end, 0.05, LEVEL.eyes * target.palette.scale, 0.03);
  for (const detune of [-8, 8]) {
    const osc = oscillator(target, "sawtooth", 41 * p, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(82 * p, end);
    osc.connect(sweep);
  }
  sweep.connect(amp);
  amp.connect(out);
  thump(target, out, when, 70 * p, 40 * p, 0.1, 0.4, 0.3);
}

/** Silencio dramático: el cambio en curso y la cola de reverberación bajan a casi nada. */
function hush(target: VoiceTarget, when: number): void {
  for (const node of [target.dry, target.reverb, target.reverbReturn]) {
    node.gain.cancelScheduledValues(when);
    node.gain.setValueAtTime(node === target.reverbReturn ? REVERB_RETURN : 1, when);
    node.gain.linearRampToValueAtTime(HUSH_LEVEL * (node === target.reverbReturn ? REVERB_RETURN : 1), when + HUSH_FADE);
  }
}

/** Fin del silencio dramático (lo llama el encaje final, y la vuelta por si se invierte durante él). */
function unhush(target: VoiceTarget, when: number): void {
  for (const node of [target.dry, target.reverb, target.reverbReturn]) {
    node.gain.cancelScheduledValues(when);
    node.gain.setValueAtTime(node === target.reverbReturn ? REVERB_RETURN : 1, when);
  }
}

function impact(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { palette } = target;
  const p = palette.pitch;
  const scale = palette.scale;
  const random = seeded(event.id, 4);
  unhush(target, when);
  const out = output(target, 0, 1);
  // Sub-golpe y bombo.
  thump(target, out, when, 48 * p, 27, 0.5, LEVEL.braamSub * Math.min(1.15, palette.sub) * scale, 2);
  thump(target, out, when, 140 * p, 45, 0.08, LEVEL.braamKick * scale, 0.5);
  // «Braam»: pila de sierras graves desafinadas (fundamental, quinta y octava), a los dos lados, con
  // un filtro que se abre de golpe y se va cerrando, muy saturada.
  const length = event.duration * 0.85;
  for (const side of [-0.7, 0.7]) {
    const wide = output(target, side, 1);
    const shaper = drive(target, Math.min(1, palette.drive + 0.45));
    const brass = filter(target, "lowpass", 160, 1.5, when);
    brass.frequency.exponentialRampToValueAtTime(2000, when + 0.09);
    brass.frequency.exponentialRampToValueAtTime(900, when + 0.6);
    brass.frequency.exponentialRampToValueAtTime(280, when + length);
    // Gruñido de medios (300 Hz–1,5 kHz) de la pila saturada: lo que se oye en un teléfono.
    const growl = filter(target, "bandpass", 700, 0.6, when);
    const growlAmp = gain(target, BRAAM_GROWL);
    shaper.connect(growl);
    growl.connect(growlAmp);
    const amp = gain(target, 0);
    amp.gain.setValueAtTime(SILENT, when);
    amp.gain.exponentialRampToValueAtTime(LEVEL.braam * scale, when + 0.03);
    amp.gain.setValueAtTime(LEVEL.braam * scale, when + 0.5);
    amp.gain.exponentialRampToValueAtTime(SILENT, when + length);
    for (const [ratio, mix] of [
      [1, 1],
      [1.5, 0.55],
      [2, 0.45],
    ] as const) {
      // Fundamental como mucho una cuarta por debajo de 55 Hz: más grave ya no se oye en un teléfono.
      const osc = oscillator(target, "sawtooth", 55 * Math.max(0.85, p) * ratio, when, when + length);
      osc.detune.setValueAtTime(side * 14 + (random() - 0.5) * 6, when);
      const oscAmp = gain(target, mix);
      osc.connect(oscAmp);
      oscAmp.connect(shaper);
    }
    // Primero se satura la pila (más armónicos) y después la filtra el «metal» que se abre y se cierra.
    shaper.connect(brass);
    brass.connect(amp);
    growlAmp.connect(amp);
    amp.connect(wide);
    // Choque metálico ancho.
    metalCrash(target, wide, when + (side > 0 ? 0.013 : 0), random, LEVEL.braamCrash * scale, 1.4, crashBand(target), 3.5);
  }
  // El material del acabado, en grande.
  impactHit(target, out, when, 2.5 * scale, random);
}

function release(target: VoiceTarget, event: SoundEvent, when: number): void {
  unhush(target, when);
  const random = seeded(event.id, 5);
  const out = output(target, 0.1, 0.35);
  // Escape grave y un cerrojo que se suelta.
  noiseBurst(target, out, when, { type: "bandpass", from: 700, to: 380, q: 1, attack: 0.01, peak: 0.24, decay: event.duration });
  impactHit(target, out, when, 0.9, random);
}

function land(target: VoiceTarget, event: SoundEvent, when: number): void {
  const p = target.palette.pitch;
  const random = seeded(event.id, 6);
  const out = output(target, 0, 0.5);
  thump(target, out, when, 70 * p, 32 * p, 0.15, 0.9 * target.palette.sub, 0.6);
  impactHit(target, out, when, 1.8 * target.palette.scale, random);
  noiseBurst(target, out, when + 0.05, { type: "lowpass", from: 600, to: 200, q: 0.6, attack: 0.02, peak: 0.12, decay: event.duration * 0.4, offset: 1.4 });
}

function fade(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0, 0.3);
  // Movimiento reducido: un roce suave y grave, sin golpes.
  noiseBurst(target, out, when, { type: "lowpass", from: 300, to: 900, q: 0.8, attack: 0.15, peak: 0.12, decay: event.duration - 0.15 });
  const hum = oscillator(target, "sine", 55 * target.palette.pitch, when, when + event.duration);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, 0.1, 0.12, event.duration - 0.12);
  hum.connect(amp);
  amp.connect(out);
}

/** Hace sonar un suceso de la partitura en la hora de audio `when`. */
export function playEvent(target: VoiceTarget, event: SoundEvent, when: number): void {
  switch (event.kind) {
    case "launch":
      launch(target, event, when);
      return;
    case "servo":
      pieces(target, event, when);
      return;
    case "micro":
      micro(target, event, when);
      return;
    case "clank":
      lock(target, event, when, 1);
      return;
    case "settle":
      lock(target, event, when, 0.6);
      return;
    case "rise":
      rise(target, event, when);
      return;
    case "eyes":
      eyes(target, event, when);
      return;
    case "hush":
      hush(target, when);
      return;
    case "impact":
      impact(target, event, when);
      return;
    case "release":
      release(target, event, when);
      return;
    case "land":
      land(target, event, when);
      return;
    case "fade":
      fade(target, event, when);
      return;
  }
}

/** Cambio de acabado: un golpe corto con el material del acabado nuevo (anticipa su sonido). */
export function playFinishChange(target: VoiceTarget, when: number): void {
  const out = output(target, 0, 0.4);
  impactHit(target, out, when, 0.8, seeded("finish", 7));
}

/**
 * Voces del sonido sintetizado (Web Audio, sin archivos): cada suceso de la
 * partitura se construye con osciladores, ruido generado y filtros, según la
 * paleta sonora del acabado (`timbre.ts`).
 *
 * - Movimiento de las piezas (`servo` en la partitura): texturas mecánicas
 *   graves y con peso (hidráulica, motor grande, roce metálico, aire, engranaje
 *   lento, trinquete, barrido de sintetizador, neumático, cadena o fuego).
 * - Encaje de cada grupo (`clank`) y asentamiento en la vuelta (`settle`): el
 *   material de golpe de la paleta (madera, acero, golpe de dibujos animados,
 *   golpe sintético, plástico hueco, martillo sobre hierro o roca).
 * - Subida de la cámara lenta, ojos e impacto final: comunes, con el registro,
 *   el material y la sala de la paleta.
 *
 * Todo pasa por el paso bajo de la paleta: cuerpo entre 60 y 400 Hz y
 * armónicos medios para los altavoces pequeños, con poca energía arriba.
 * Todo se programa en la hora de audio `when` que recibe la voz. Funciona en un
 * `AudioContext` (en vivo) y en un `OfflineAudioContext` (grabaciones).
 */

import { parkMiller } from "@/lib/math";

import type { SoundEvent } from "./cues";
import { softClipCurve } from "./mixer";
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
/** Nivel de la capa armónica de los golpes graves (se oyen en altavoces pequeños). */
const HARMONIC_LEVEL = 0.45;
/** Corte de la capa armónica de los golpes graves, en Hz. */
const HARMONIC_CUTOFF = 1000;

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
  /** Bus seco. */
  readonly dry: AudioNode;
  /** Envío a la reverberación. */
  readonly reverb: AudioNode;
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
    const start = Math.round(((tooth + (jitter() - 0.5) * 0.2) / CLICKS_PER_SECOND) * rate);
    const level = 0.6 + 0.4 * jitter();
    const tone = 180 + 140 * jitter();
    const length = Math.round(0.03 * rate);
    for (let i = 0; i < length && start + i < clickData.length; i += 1) {
      if (start + i < 0) continue;
      const t = i / rate;
      const env = Math.exp(-t / 0.006);
      clickData[start + i] = (clickData[start + i] ?? 0) + level * env * (Math.sin(2 * Math.PI * tone * t) * 0.8 + (jitter() * 2 - 1) * 0.2);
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
 * envío a la sala (`send` × la sala de la paleta).
 */
function output(target: VoiceTarget, pan: number, send: number): GainNode {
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
  const amount = send * palette.room;
  if (amount > 0) {
    const sendGain = context.createGain();
    sendGain.gain.value = amount;
    panner.connect(sendGain);
    sendGain.connect(target.reverb);
  }
  return input;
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

/** Modulación de amplitud: un oscilador lento que mueve la ganancia de `node` alrededor de su valor. */
function wobble(target: VoiceTarget, param: AudioParam, when: number, end: number, rate: number, depth: number, type: OscillatorType = "sine"): void {
  const lfo = oscillator(target, type, rate, when, end);
  const amount = gain(target, depth);
  lfo.connect(amount);
  amount.connect(param);
}

/**
 * Golpe grave con caída de tono. Lleva una capa en diente de sierra con paso
 * bajo, más corta: sus armónicos medios hacen que se oiga en un teléfono.
 */
function thump(target: VoiceTarget, out: AudioNode, when: number, from: number, to: number, drop: number, peak: number, decay: number): void {
  const end = when + decay + 0.01;
  const osc = oscillator(target, "sine", from, when, end);
  osc.frequency.exponentialRampToValueAtTime(to, when + drop);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, 0.003, peak, decay);
  osc.connect(amp);
  amp.connect(out);
  // Diente de sierra a la misma altura con paso bajo: armónicos de 2 a 15 veces la fundamental.
  const harmonic = oscillator(target, "sawtooth", from, when, end);
  harmonic.frequency.exponentialRampToValueAtTime(to, when + drop);
  const harmonicLow = filter(target, "lowpass", HARMONIC_CUTOFF, 0.7, when);
  const harmonicAmp = gain(target, 0);
  attackDecay(harmonicAmp.gain, when, 0.003, peak * HARMONIC_LEVEL, decay * 0.6);
  harmonic.connect(harmonicLow);
  harmonicLow.connect(harmonicAmp);
  harmonicAmp.connect(out);
}

/** Parciales que resuenan (placa, barra o bloque), con caídas más cortas cuanto más agudos. */
function partials(target: VoiceTarget, out: AudioNode, when: number, base: number, ratios: readonly number[], peak: number, ring: number): void {
  ratios.forEach((ratio, i) => {
    const frequency = base * ratio;
    if (frequency > target.context.sampleRate / 2.2) return;
    const decay = ring / (1 + i * 0.6);
    const osc = oscillator(target, "sine", frequency, when, when + decay + 0.01);
    osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 5, when);
    const amp = gain(target, 0);
    attackDecay(amp.gain, when, 0.002, peak / Math.pow(i + 1, 0.8), decay);
    osc.connect(amp);
    amp.connect(out);
  });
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
  band.frequency.exponentialRampToValueAtTime(options.to, end);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, options.attack, options.peak, options.decay);
  source.connect(band);
  band.connect(amp);
  amp.connect(out);
}

/** Desplazamiento determinista en los búferes para cada suceso (dos sucesos no suenan idénticos). */
function offsetOf(event: SoundEvent): number {
  let hash = 0;
  for (const char of event.id) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return (hash / 9973) * NOISE_SECONDS;
}

/* Material del golpe. */

/**
 * Golpe del material de la paleta. `scale` lo agranda (0,35 al cambiar de
 * acabado, 0,6 al asentarse, 1 al encajar, 2 en el impacto final) y alarga su
 * resonancia; `pitch` lo afina por grupo.
 */
function hit(target: VoiceTarget, out: AudioNode, when: number, scale: number, pitch: number, offset: number): void {
  const p = target.palette.pitch * pitch;
  const s = scale;
  const ring = Math.sqrt(s);
  const recipes: Readonly<Record<HitMaterial, () => void>> = {
    // Madera o resina: golpe corto y redondo, sin cola.
    wood: () => {
      thump(target, out, when, 190 * p, 115 * p, 0.03, 0.5 * s, 0.11);
      partials(target, out, when, 240 * p, [1, 2.32, 3.9], 0.22 * s, 0.09 * ring);
      noiseBurst(target, out, when, { type: "bandpass", from: 900, to: 600, q: 1.4, attack: 0.001, peak: 0.18 * s, decay: 0.025, offset });
    },
    // Acero pesado: cuerpo grave y placa que resuena largo.
    steel: () => {
      thump(target, out, when, 95 * p, 45 * p, 0.08, 0.55 * s, 0.3);
      partials(target, out, when, 118 * p, [1, 2.76, 5.4, 8.93], 0.34 * s, 1.1 * ring);
      noiseBurst(target, out, when, { type: "bandpass", from: 1300, to: 700, q: 2, attack: 0.001, peak: 0.12 * s, decay: 0.05, offset });
    },
    // Dibujos animados: mucha pegada, caída de tono rápida y seco; sin pitidos.
    cartoon: () => {
      thump(target, out, when, 175 * p, 45 * p, 0.05, 0.85 * s, 0.17);
      const bonk = oscillator(target, "sine", 250 * p, when, when + 0.14);
      bonk.frequency.exponentialRampToValueAtTime(115 * p, when + 0.1);
      const bonkAmp = gain(target, 0);
      attackDecay(bonkAmp.gain, when, 0.002, 0.28 * s, 0.12);
      bonk.connect(bonkAmp);
      bonkAmp.connect(out);
      noiseBurst(target, out, when, { type: "lowpass", from: 1800, to: 500, q: 0.8, attack: 0.001, peak: 0.32 * s, decay: 0.045, offset });
    },
    // Sintético: seno con caída de tono y un cuadrado que pasa por un filtro resonante que se cierra.
    synth: () => {
      thump(target, out, when, 115 * p, 40 * p, 0.1, 0.6 * s, 0.3);
      const end = when + 0.3 * ring;
      const square = oscillator(target, "square", 110 * p, when, end);
      const sweep = filter(target, "lowpass", 1500, 9, when);
      sweep.frequency.exponentialRampToValueAtTime(170, end);
      const squareAmp = gain(target, 0);
      attackDecay(squareAmp.gain, when, 0.003, 0.14 * s, 0.28 * ring);
      square.connect(sweep);
      sweep.connect(squareAmp);
      squareAmp.connect(out);
      // Brillo digital controlado: un destello corto en registro medio.
      const blip = oscillator(target, "triangle", 660 * p, when, when + 0.08);
      blip.frequency.exponentialRampToValueAtTime(330 * p, when + 0.07);
      const blipAmp = gain(target, 0);
      attackDecay(blipAmp.gain, when, 0.002, 0.05 * s, 0.06);
      blip.connect(blipAmp);
      blipAmp.connect(out);
    },
    // Plástico hueco: «clac» de banda estrecha en registro medio y un cuerpo corto.
    plastic: () => {
      noiseBurst(target, out, when, { type: "bandpass", from: 520 * p, to: 480 * p, q: 5, attack: 0.001, peak: 0.8 * s, decay: 0.07, offset });
      const knock = oscillator(target, "sine", 330 * p, when, when + 0.1);
      knock.frequency.exponentialRampToValueAtTime(260 * p, when + 0.06);
      const knockAmp = gain(target, 0);
      attackDecay(knockAmp.gain, when, 0.001, 0.26 * s, 0.08);
      knock.connect(knockAmp);
      knockAmp.connect(out);
      thump(target, out, when, 130 * p, 85 * p, 0.04, 0.25 * s, 0.08);
    },
    // Martillo sobre hierro: muy grave, golpe sucio y resonancia corta y oscura.
    iron: () => {
      thump(target, out, when, 72 * p, 34 * p, 0.1, 0.7 * s, 0.36);
      partials(target, out, when, 88 * p, [1, 2.32, 4.25, 6.63], 0.24 * s, 0.55 * ring);
      noiseBurst(target, out, when, { type: "lowpass", from: 1400, to: 300, q: 0.9, attack: 0.001, peak: 0.42 * s, decay: 0.12, offset });
    },
    // Roca: retumbo muy grave, ruido sordo que rueda y algún chispazo.
    rock: () => {
      thump(target, out, when, 56 * p, 28 * p, 0.15, 0.8 * s, 0.5);
      noiseBurst(target, out, when, { type: "lowpass", from: 800, to: 150, q: 0.7, attack: 0.004, peak: 0.55 * s, decay: 0.45 * ring, offset });
      const crackle = bufferSource(target, target.buffers.crackle, when, when + 0.35, offset);
      const crackleBand = filter(target, "bandpass", 900, 0.8, when);
      const crackleAmp = gain(target, 0);
      attackDecay(crackleAmp.gain, when, 0.005, 0.5 * s, 0.3);
      crackle.connect(crackleBand);
      crackleBand.connect(crackleAmp);
      crackleAmp.connect(out);
    },
  };
  recipes[target.palette.hit]();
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
  const [rise, settle] = forward ? [1.25, 1.12] : [0.85, 0.8];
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
      const source = bufferSource(target, target.buffers.clicks, when, end, offset % 1);
      // Engranaje lento (unos 7 dientes por segundo), trinquete de cuerda que acelera, o cadena irregular.
      const [from, to, center, q] =
        layer.kind === "gears" ? [0.32, 0.42, 420, 1.2] : layer.kind === "ratchet" ? [0.55, 0.95, 400, 2.5] : [0.45, 0.6, 1050, 3];
      source.playbackRate.setValueAtTime(from, when);
      source.playbackRate.linearRampToValueAtTime(forward ? to : from * 0.9, end);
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
      // Barrido de filtro analógico sobre dos sierras graves desafinadas.
      const sweep = filter(target, "lowpass", 170, 9, when);
      sweep.frequency.exponentialRampToValueAtTime(1300, when + duration * 0.5);
      sweep.frequency.exponentialRampToValueAtTime(240, end);
      for (const detune of [-9, 9]) {
        const osc = oscillator(target, "sawtooth", 55 * p, when, end);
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

/** Todas las capas de movimiento de la paleta. */
function motion(target: VoiceTarget, out: AudioNode, when: number, duration: number, forward: boolean, level: number, offset: number): void {
  for (const layer of target.palette.motion) motionLayer(target, out, layer, when, duration, forward, level, offset);
}

/* Voces de la partitura. */

function launch(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0, 0.35);
  // Las piezas arrancan: las texturas de la paleta durante todo el tramo rápido.
  motion(target, out, when, event.duration, true, 1.15, offsetOf(event));
  // Cierre que se suelta.
  hit(target, out, when, 0.5, 0.8, offsetOf(event));
  // Barrido de aire grave que acompaña al giro de la cámara.
  const air = target.context.createStereoPanner();
  air.pan.setValueAtTime(-0.5, when);
  air.pan.linearRampToValueAtTime(0.5, when + event.duration);
  air.connect(out);
  noiseBurst(target, air, when, { type: "lowpass", from: 220, to: 700, q: 0.8, attack: event.duration * 0.5, peak: 0.14, decay: event.duration * 0.5, offset: 0.3 });
}

function pieces(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, event.pan, 0.2);
  motion(target, out, when, Math.max(0.25, event.duration), event.direction === 1, 0.5 + 0.5 * event.weight, offsetOf(event));
}

function lock(target: VoiceTarget, event: SoundEvent, when: number, scale: number): void {
  const out = output(target, event.pan, 0.5);
  hit(target, out, when, scale * (0.55 + 0.45 * event.weight), event.pitch, offsetOf(event));
}

function rise(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { palette } = target;
  const p = palette.pitch;
  const end = when + event.duration;
  const out = output(target, 0, 0.5);
  // Sierras graves que suben una octava y media con el filtro abriéndose hasta el medio.
  const low = filter(target, "lowpass", 160, 3, when);
  low.frequency.exponentialRampToValueAtTime(Math.min(1300, palette.cutoff), end);
  const amp = gain(target, 0);
  amp.gain.setValueAtTime(SILENT, when);
  amp.gain.exponentialRampToValueAtTime(0.025, when + 0.1);
  amp.gain.exponentialRampToValueAtTime(0.12, end - 0.03);
  amp.gain.linearRampToValueAtTime(0, end);
  for (const detune of [-12, 0, 12]) {
    const osc = oscillator(target, "sawtooth", 55 * p, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(155 * p, end);
    osc.connect(low);
  }
  low.connect(amp);
  amp.connect(out);
  // Sub-grave que crece.
  const sub = oscillator(target, "sine", 38 * p, when, end);
  sub.frequency.exponentialRampToValueAtTime(52 * p, end);
  const subAmp = gain(target, 0);
  attackHoldRelease(subAmp.gain, when, end, event.duration * 0.6, 0.08 * palette.sub, 0.05);
  sub.connect(subAmp);
  subAmp.connect(out);
  // La textura de la paleta, que crece hasta los ojos.
  motion(target, out, when, event.duration, true, 0.7, 1.1);
}

function eyes(target: VoiceTarget, event: SoundEvent, when: number): void {
  const p = target.palette.pitch;
  const out = output(target, 0, 0.6);
  // Encendido grave: una quinta que se abre desde abajo, con un poco de modulación.
  for (const [frequency, level] of [
    [110, 0.16],
    [165, 0.09],
    [220, 0.05],
  ] as const) {
    const osc = oscillator(target, "sine", frequency * 0.5 * p, when, when + event.duration);
    osc.frequency.exponentialRampToValueAtTime(frequency * p, when + 0.18);
    const amp = gain(target, 0);
    attackDecay(amp.gain, when, 0.06, level, event.duration - 0.1);
    osc.connect(amp);
    amp.connect(out);
  }
  const hum = oscillator(target, "sawtooth", 55 * p, when, when + 0.5);
  const humLow = filter(target, "lowpass", 900, 4, when);
  humLow.frequency.exponentialRampToValueAtTime(200, when + 0.45);
  const humAmp = gain(target, 0);
  attackDecay(humAmp.gain, when, 0.01, 0.09, 0.42);
  hum.connect(humLow);
  humLow.connect(humAmp);
  humAmp.connect(out);
}

function impact(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { palette, context } = target;
  const p = palette.pitch;
  const out = output(target, 0, 1);
  // Bombo y sub-grave largo.
  thump(target, out, when, 150 * p, 44 * p, 0.09, 1, 0.5);
  thump(target, out, when, 52 * p, 30 * p, 0.6, 0.35 * palette.sub, 1);
  // El material de la paleta en grande, saturado.
  const crash = gain(target, 1);
  const drive = context.createWaveShaper();
  drive.curve = softClipCurve(palette.drive);
  drive.oversample = "2x";
  hit(target, crash, when, 1.9, 0.75, 0.7);
  crash.connect(drive);
  drive.connect(out);
  // Crujido sordo.
  noiseBurst(target, out, when, { type: "lowpass", from: 1200, to: 260, q: 0.9, attack: 0.002, peak: 0.45, decay: 0.6 });
  noiseBurst(target, out, when + 0.02, { type: "lowpass", from: 500, to: 120, q: 0.7, attack: 0.02, peak: 0.12, decay: event.duration * 0.5, offset: 0.9 });
}

function release(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0.1, 0.3);
  // Escape grave y un cierre que se suelta.
  noiseBurst(target, out, when, { type: "bandpass", from: 700, to: 380, q: 1, attack: 0.01, peak: 0.24, decay: event.duration });
  hit(target, out, when, 0.5, 1.1, offsetOf(event));
}

function land(target: VoiceTarget, event: SoundEvent, when: number): void {
  const p = target.palette.pitch;
  const out = output(target, 0, 0.4);
  thump(target, out, when, 85 * p, 36 * p, 0.12, 0.9, 0.42);
  thump(target, out, when + 0.11, 64 * p, 40 * p, 0.08, 0.35, 0.25);
  hit(target, out, when, 0.8, 0.9, offsetOf(event));
  noiseBurst(target, out, when + 0.05, { type: "lowpass", from: 600, to: 200, q: 0.6, attack: 0.02, peak: 0.12, decay: event.duration * 0.4, offset: 1.4 });
}

function fade(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0, 0.3);
  // Movimiento reducido: dos notas suaves y graves, sin golpes.
  const notes = event.direction === 1 ? [196, 294] : [294, 196];
  notes.forEach((frequency, i) => {
    const start = when + i * 0.09;
    const osc = oscillator(target, "sine", frequency * target.palette.pitch, start, start + event.duration);
    const amp = gain(target, 0);
    attackDecay(amp.gain, start, 0.02, 0.14, event.duration - 0.05);
    osc.connect(amp);
    amp.connect(out);
  });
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
  hit(target, out, when, 0.4, 1, 0.5);
}

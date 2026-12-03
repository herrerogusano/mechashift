/**
 * Voces del sonido sintetizado (Web Audio, sin archivos): cada suceso de la
 * partitura se construye con osciladores, ruido generado y filtros.
 *
 * - Servo: motor que acelera (dos dientes de sierra desafinados con filtro de
 *   banda) y engranaje (tren de chasquidos generado) mientras se mueve el grupo.
 * - Golpe de encaje: golpe grave con caída de tono, parciales metálicos que
 *   resuenan (timbre del acabado) y un chasquido de ataque.
 * - Subida de la cámara lenta: dientes de sierra que suben de tono con el filtro
 *   abriéndose, trémolo que acelera, ruido que sube y un sub-grave sostenido.
 * - Ojos: encendido con modulación de frecuencia y un brillo agudo con cola.
 * - Impacto final: bombo con caída de tono, sub-grave largo, choque metálico
 *   saturado, crujido de ruido y mucho envío a la reverberación.
 *
 * Todo se programa en la hora de audio `when` que recibe la voz. Funciona en
 * un `AudioContext` (en vivo) y en un `OfflineAudioContext` (grabaciones).
 */

import { parkMiller } from "@/lib/math";

import { softClipCurve } from "./mixer";
import type { SoundEvent } from "./cues";
import type { Timbre } from "./timbre";

/** Valor mínimo de las rampas exponenciales (no admiten 0). */
const SILENT = 0.0001;
/** Margen tras el final de una envolvente antes de parar la fuente, en segundos. */
const STOP_MARGIN = 0.05;
/** Semillas del ruido y del engranaje generados. */
const NOISE_SEED = 7331;
const RATCHET_SEED = 2203;
const NOISE_SECONDS = 2;
/** Engranaje: duración del búfer, dientes por segundo y duración de cada chasquido. */
const RATCHET_SECONDS = 1;
const RATCHET_TEETH_PER_SECOND = 22;
const RATCHET_CLICK_SECONDS = 0.004;
/** Nivel de la capa armónica de los golpes graves, respecto al golpe. */
const HARMONIC_LEVEL = 0.3;

/*
 * Jerarquía de la mezcla (picos de cada capa antes del compresor): los servos y el arranque
 * quedan por debajo para que los golpes de encaje se distingan, la subida crece hacia los ojos y
 * el impacto final es lo más fuerte, con la cola de reverberación más larga.
 */
const LEVEL = {
  launchAir: 0.2,
  launchBed: 0.07,
  launchHit: 0.42,
  servoMotor: 0.065,
  servoGear: 0.13,
  clankBody: 0.5,
  clankMetal: 0.26,
  clankClick: 0.28,
  riseSaw: 0.11,
  riseNoise: 0.09,
  riseSub: 0.18,
  impactKick: 1,
  impactSub: 0.75,
  impactMetal: 0.5,
  impactMetalHigh: 0.3,
  impactCrack: 0.55,
} as const;

/** Búferes generados que comparten las voces. */
export interface VoiceBuffers {
  readonly noise: AudioBuffer;
  readonly ratchet: AudioBuffer;
}

/** Lo que necesita una voz para sonar. */
export interface VoiceTarget {
  readonly context: BaseAudioContext;
  /** Bus seco. */
  readonly dry: AudioNode;
  /** Envío a la reverberación. */
  readonly reverb: AudioNode;
  readonly buffers: VoiceBuffers;
  readonly timbre: Timbre;
  /** Recoge las fuentes que se crean (para poder pararlas). */
  readonly sources: AudioScheduledSourceNode[];
}

export function createVoiceBuffers(context: BaseAudioContext): VoiceBuffers {
  const rate = context.sampleRate;
  const noise = context.createBuffer(1, Math.round(NOISE_SECONDS * rate), rate);
  const random = parkMiller(NOISE_SEED);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = random() * 2 - 1;

  // Engranaje: un chasquido corto por diente, con nivel y timbre algo distintos en cada uno.
  const ratchet = context.createBuffer(1, Math.round(RATCHET_SECONDS * rate), rate);
  const clicks = ratchet.getChannelData(0);
  const jitter = parkMiller(RATCHET_SEED);
  const teeth = Math.round(RATCHET_SECONDS * RATCHET_TEETH_PER_SECOND);
  const clickLength = Math.round(RATCHET_CLICK_SECONDS * rate);
  for (let tooth = 0; tooth < teeth; tooth += 1) {
    const start = Math.round((tooth / RATCHET_TEETH_PER_SECOND) * rate);
    const level = 0.55 + 0.45 * jitter();
    const ring = 2400 + 1600 * jitter();
    for (let i = 0; i < clickLength * 3 && start + i < clicks.length; i += 1) {
      const t = i / rate;
      const env = Math.exp(-i / clickLength);
      clicks[start + i] = (clicks[start + i] ?? 0) + level * env * (Math.sin(2 * Math.PI * ring * t) * 0.7 + (jitter() * 2 - 1) * 0.3);
    }
  }
  return { noise, ratchet };
}

/* Ayudas de construcción. */

interface Output {
  /** Entrada de la voz: va al bus seco (con posición estéreo) y al envío de reverberación. */
  readonly input: GainNode;
}

function output(target: VoiceTarget, pan: number, send: number): Output {
  const { context } = target;
  const input = context.createGain();
  const panner = context.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  input.connect(panner);
  panner.connect(target.dry);
  if (send > 0) {
    const sendGain = context.createGain();
    sendGain.gain.value = send;
    panner.connect(sendGain);
    sendGain.connect(target.reverb);
  }
  return { input };
}

/** Envolvente ataque-caída: sube a `peak` en `attack` y cae a silencio en `decay`. */
function attackDecay(param: AudioParam, when: number, attack: number, peak: number, decay: number): number {
  param.setValueAtTime(SILENT, when);
  param.exponentialRampToValueAtTime(Math.max(SILENT, peak), when + attack);
  param.exponentialRampToValueAtTime(SILENT, when + attack + decay);
  return when + attack + decay;
}

/** Envolvente ataque-sostén-salida: sube en `attack`, se mantiene y sale en `release` antes de `end`. */
function attackHoldRelease(param: AudioParam, when: number, end: number, attack: number, peak: number, release: number): void {
  const top = Math.max(SILENT, peak);
  const releaseAt = Math.max(when + attack, end - release);
  param.setValueAtTime(SILENT, when);
  param.exponentialRampToValueAtTime(top, when + attack);
  param.setValueAtTime(top, releaseAt);
  param.exponentialRampToValueAtTime(SILENT, end);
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

/**
 * Golpe grave con caída de tono (bombo, cuerpo de un golpe). Lleva una capa en
 * triángulo una octava más arriba, más corta: sus armónicos hacen que el golpe
 * se oiga también en altavoces pequeños (teléfonos), que no dan los graves.
 */
function thump(target: VoiceTarget, out: AudioNode, when: number, from: number, to: number, drop: number, peak: number, decay: number): void {
  const end = when + decay + 0.01;
  const osc = oscillator(target, "sine", from, when, end);
  osc.frequency.exponentialRampToValueAtTime(to, when + drop);
  const amp = gain(target, 0);
  attackDecay(amp.gain, when, 0.003, peak, decay);
  osc.connect(amp);
  amp.connect(out);
  const harmonic = oscillator(target, "triangle", from * 2, when, end);
  harmonic.frequency.exponentialRampToValueAtTime(to * 2, when + drop);
  const harmonicAmp = gain(target, 0);
  attackDecay(harmonicAmp.gain, when, 0.003, peak * HARMONIC_LEVEL, decay * 0.5);
  harmonic.connect(harmonicAmp);
  harmonicAmp.connect(out);
}

/** Parciales metálicos que resuenan con el timbre del acabado. */
function metal(target: VoiceTarget, out: AudioNode, when: number, base: number, peak: number, ringScale: number): void {
  const { timbre } = target;
  timbre.partials.forEach((ratio, i) => {
    const frequency = base * ratio;
    if (frequency > target.context.sampleRate / 2.2) return;
    const decay = (timbre.ring * ringScale) / (1 + i * 0.55);
    const osc = oscillator(target, "sine", frequency, when, when + decay + 0.01);
    // Un leve batido entre parciales: suena a chapa, no a campana afinada.
    osc.detune.setValueAtTime((i % 2 === 0 ? 1 : -1) * 6, when);
    const amp = gain(target, 0);
    attackDecay(amp.gain, when, 0.002, peak / Math.pow(i + 1, 0.75), decay);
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

/** Desplazamiento determinista en el ruido para cada suceso (dos golpes no suenan idénticos). */
function noiseOffset(event: SoundEvent): number {
  let hash = 0;
  for (const char of event.id) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return (hash / 9973) * NOISE_SECONDS;
}

/* Voces. */

function launch(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre } = target;
  const end = when + event.duration;
  // Barrido de aire que acompaña al giro de la cámara, de izquierda a derecha.
  const air = output(target, 0, 0.25);
  const panner = target.context.createStereoPanner();
  panner.pan.setValueAtTime(-0.6, when);
  panner.pan.linearRampToValueAtTime(0.6, end);
  const source = bufferSource(target, target.buffers.noise, when, end, 0.3);
  const band = filter(target, "bandpass", 260, 0.8, when);
  band.frequency.exponentialRampToValueAtTime(1900 * timbre.brightness, when + event.duration * 0.55);
  band.frequency.exponentialRampToValueAtTime(500, end);
  const amp = gain(target, 0);
  amp.gain.setValueAtTime(SILENT, when);
  amp.gain.exponentialRampToValueAtTime(LEVEL.launchAir, when + event.duration * 0.5);
  amp.gain.exponentialRampToValueAtTime(SILENT, end);
  source.connect(band);
  band.connect(amp);
  amp.connect(panner);
  panner.connect(air.input);

  // Retumbo hidráulico durante el tramo rápido.
  const bed = output(target, 0, 0.1);
  const low = filter(target, "lowpass", 160, 1.2, when);
  low.frequency.exponentialRampToValueAtTime(520 * timbre.brightness, when + event.duration * 0.7);
  const bedAmp = gain(target, 0);
  attackHoldRelease(bedAmp.gain, when, end, 0.18, LEVEL.launchBed, event.duration * 0.35);
  for (const [frequency, detune] of [
    [55, 0],
    [55, 9],
    [82.4, -6],
  ] as const) {
    const osc = oscillator(target, "sawtooth", frequency * timbre.pitch, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(frequency * timbre.pitch * 1.5, end);
    osc.connect(low);
  }
  low.connect(bedAmp);
  bedAmp.connect(bed.input);

  // Primer tirón: chasquido de cierre que se suelta y golpe grave.
  const hit = output(target, 0, 0.2);
  thump(target, hit.input, when, 70 * timbre.pitch, 38, 0.12, LEVEL.launchHit, 0.32);
  noiseBurst(target, hit.input, when, { type: "highpass", from: 3200, to: 5200, q: 0.7, attack: 0.002, peak: 0.28, decay: 0.05 });
}

function servo(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre } = target;
  const forward = event.direction === 1;
  const duration = Math.max(0.18, event.duration);
  const end = when + duration;
  const out = output(target, event.pan, 0.12);
  const level = 0.5 + 0.5 * event.weight;

  // Motor: arranca, acelera y se mantiene con carga (en la vuelta, al revés).
  const base = 120 * event.pitch * timbre.pitch;
  const [from, peak, settle] = forward ? [base, base * 2.3, base * 1.9] : [base * 2.1, base * 1.6, base * 1.1];
  const band = filter(target, "bandpass", 700 * timbre.brightness * event.pitch, 1.6, when);
  band.frequency.exponentialRampToValueAtTime(1500 * timbre.brightness * event.pitch, when + duration * 0.4);
  const motorAmp = gain(target, 0);
  attackHoldRelease(motorAmp.gain, when, end, 0.035, LEVEL.servoMotor * level, Math.min(0.12, duration * 0.3));
  for (const detune of [-8, 8]) {
    const osc = oscillator(target, "sawtooth", from, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(peak, when + duration * 0.4);
    osc.frequency.exponentialRampToValueAtTime(settle, end);
    osc.connect(band);
  }
  band.connect(motorAmp);
  motorAmp.connect(out.input);

  // Engranaje: tren de chasquidos que acelera con el motor.
  const ratchet = bufferSource(target, target.buffers.ratchet, when, end, noiseOffset(event) % 1);
  ratchet.playbackRate.setValueAtTime(forward ? 0.7 : 1.3, when);
  ratchet.playbackRate.linearRampToValueAtTime(forward ? 1.35 : 0.8, end);
  const ratchetBand = filter(target, "bandpass", 2600 * timbre.brightness, 1.1, when);
  const ratchetAmp = gain(target, 0);
  attackHoldRelease(ratchetAmp.gain, when, end, 0.02, LEVEL.servoGear * level, Math.min(0.1, duration * 0.25));
  ratchet.connect(ratchetBand);
  ratchetBand.connect(ratchetAmp);
  ratchetAmp.connect(out.input);
}

function clank(target: VoiceTarget, event: SoundEvent, when: number, scale: number): void {
  const { timbre } = target;
  const out = output(target, event.pan, 0.28 * scale);
  const level = (0.45 + 0.55 * event.weight) * scale;
  // Cuerpo grave del golpe.
  thump(target, out.input, when, 105 * timbre.pitch * event.pitch, 46, 0.08, LEVEL.clankBody * level, 0.26);
  // Chapa que resuena.
  metal(target, out.input, when, 240 * timbre.pitch * event.pitch, LEVEL.clankMetal * level, scale);
  // Ataque: chasquido seco.
  noiseBurst(target, out.input, when, {
    type: "highpass",
    from: 1600 * timbre.brightness,
    to: 2600 * timbre.brightness,
    q: 0.8,
    attack: 0.001,
    peak: LEVEL.clankClick * level,
    decay: 0.035,
    offset: noiseOffset(event),
  });
}

function rise(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre, context } = target;
  const end = when + event.duration;
  const out = output(target, 0, 0.35);

  // Dientes de sierra que suben de tono con el filtro abriéndose y trémolo que acelera.
  const low = filter(target, "lowpass", 380, 2.2, when);
  low.frequency.exponentialRampToValueAtTime(4200 * timbre.brightness, end);
  const tremolo = gain(target, 1);
  const lfo = oscillator(target, "sine", 4, when, end);
  lfo.frequency.exponentialRampToValueAtTime(15, end);
  const depth = gain(target, 0.35);
  lfo.connect(depth);
  depth.connect(tremolo.gain);
  const amp = gain(target, 0);
  amp.gain.setValueAtTime(SILENT, when);
  amp.gain.exponentialRampToValueAtTime(0.03, when + 0.08);
  amp.gain.exponentialRampToValueAtTime(LEVEL.riseSaw, end - 0.03);
  amp.gain.linearRampToValueAtTime(0, end);
  for (const detune of [-14, 0, 14]) {
    const osc = oscillator(target, "sawtooth", 110 * timbre.pitch, when, end);
    osc.detune.setValueAtTime(detune, when);
    osc.frequency.exponentialRampToValueAtTime(440 * timbre.pitch, end);
    osc.connect(low);
  }
  low.connect(tremolo);
  tremolo.connect(amp);
  amp.connect(out.input);

  // Ruido que sube.
  const source = bufferSource(target, target.buffers.noise, when, end, 1.1);
  const high = filter(target, "highpass", 500, 0.7, when);
  high.frequency.exponentialRampToValueAtTime(6000 * timbre.brightness, end);
  const noiseAmp = gain(target, 0);
  noiseAmp.gain.setValueAtTime(SILENT, when);
  noiseAmp.gain.exponentialRampToValueAtTime(LEVEL.riseNoise, end - 0.03);
  noiseAmp.gain.linearRampToValueAtTime(0, end);
  source.connect(high);
  high.connect(noiseAmp);
  noiseAmp.connect(out.input);

  // Sub-grave sostenido que sube un poco.
  const sub = oscillator(target, "sine", 41 * timbre.pitch, when, end);
  sub.frequency.exponentialRampToValueAtTime(55 * timbre.pitch, end);
  const subAmp = context.createGain();
  attackHoldRelease(subAmp.gain, when, end, event.duration * 0.6, LEVEL.riseSub * timbre.sub, 0.05);
  sub.connect(subAmp);
  subAmp.connect(out.input);
}

function eyes(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre } = target;
  const out = output(target, 0, 0.5);
  const base = 660 * timbre.pitch;
  // Encendido: portadora que sube con modulación de frecuencia.
  const carrier = oscillator(target, "sine", base, when, when + 0.5);
  carrier.frequency.exponentialRampToValueAtTime(base * 2, when + 0.09);
  const modulator = oscillator(target, "sine", base * 3.5, when, when + 0.5);
  const index = gain(target, 0);
  index.gain.setValueAtTime(base * 2, when);
  index.gain.exponentialRampToValueAtTime(1, when + 0.4);
  modulator.connect(index);
  index.connect(carrier.frequency);
  const carrierAmp = gain(target, 0);
  attackDecay(carrierAmp.gain, when, 0.01, 0.16, 0.45);
  carrier.connect(carrierAmp);
  carrierAmp.connect(out.input);
  // Brillo agudo con cola.
  for (const [ratio, level] of [
    [3, 0.06],
    [4, 0.045],
    [6.02, 0.025],
  ] as const) {
    const osc = oscillator(target, "sine", base * ratio * 0.5, when + 0.03, when + event.duration);
    const amp = gain(target, 0);
    attackDecay(amp.gain, when + 0.03, 0.04, level, event.duration - 0.08);
    osc.connect(amp);
    amp.connect(out.input);
  }
  // Chispazo eléctrico.
  const zap = oscillator(target, "sawtooth", 190 * timbre.pitch, when, when + 0.25);
  zap.frequency.exponentialRampToValueAtTime(70, when + 0.22);
  const zapBand = filter(target, "bandpass", 1800, 3, when);
  zapBand.frequency.exponentialRampToValueAtTime(400, when + 0.22);
  const zapAmp = gain(target, 0);
  attackDecay(zapAmp.gain, when, 0.004, 0.12, 0.22);
  zap.connect(zapBand);
  zapBand.connect(zapAmp);
  zapAmp.connect(out.input);
}

function impact(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre, context } = target;
  const out = output(target, 0, 0.75);
  // Bombo: golpe con caída de tono muy rápida.
  thump(target, out.input, when, 150 * timbre.pitch, 44, 0.09, LEVEL.impactKick, 0.5);
  // Sub-grave largo.
  thump(target, out.input, when, 52 * timbre.pitch, 30, 0.6, LEVEL.impactSub * timbre.sub, 1.5);

  // Choque metálico saturado.
  const crash = gain(target, 1);
  const drive = context.createWaveShaper();
  drive.curve = softClipCurve(timbre.drive);
  drive.oversample = "2x";
  metal(target, crash, when, 150 * timbre.pitch, LEVEL.impactMetal, 2.3);
  metal(target, crash, when + 0.012, 233 * timbre.pitch, LEVEL.impactMetalHigh, 1.6);
  crash.connect(drive);
  drive.connect(out.input);

  // Crujido y siseo de cola.
  noiseBurst(target, out.input, when, { type: "bandpass", from: 1400 * timbre.brightness, to: 380, q: 0.9, attack: 0.002, peak: LEVEL.impactCrack, decay: 0.6 });
  noiseBurst(target, out.input, when + 0.02, { type: "highpass", from: 4000, to: 7000, q: 0.5, attack: 0.01, peak: 0.1, decay: event.duration * 0.5, offset: 0.7 });
}

function release(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0.1, 0.25);
  // Escape neumático y un cierre que se suelta.
  noiseBurst(target, out.input, when, { type: "highpass", from: 2400, to: 1200, q: 0.6, attack: 0.008, peak: 0.26, decay: event.duration });
  clank(target, { ...event, pitch: 1.3, weight: 0.5 }, when, 0.6);
}

function land(target: VoiceTarget, event: SoundEvent, when: number): void {
  const { timbre } = target;
  const out = output(target, 0, 0.3);
  // Aterrizaje: golpe grave, suspensión y escape neumático corto.
  thump(target, out.input, when, 85 * timbre.pitch, 36, 0.12, 0.9, 0.42);
  thump(target, out.input, when + 0.11, 64 * timbre.pitch, 40, 0.08, 0.35, 0.25);
  noiseBurst(target, out.input, when, { type: "lowpass", from: 700, to: 140, q: 0.8, attack: 0.003, peak: 0.38, decay: 0.32 });
  metal(target, out.input, when, 180 * timbre.pitch, 0.12, 0.9);
  noiseBurst(target, out.input, when + 0.05, { type: "highpass", from: 3000, to: 1800, q: 0.6, attack: 0.02, peak: 0.12, decay: event.duration * 0.4, offset: 1.4 });
}

function fade(target: VoiceTarget, event: SoundEvent, when: number): void {
  const out = output(target, 0, 0.3);
  // Movimiento reducido: dos notas suaves, sin golpes.
  const notes = event.direction === 1 ? [523.25, 783.99] : [783.99, 523.25];
  notes.forEach((frequency, i) => {
    const start = when + i * 0.09;
    const osc = oscillator(target, "sine", frequency * target.timbre.pitch, start, start + event.duration);
    const amp = gain(target, 0);
    attackDecay(amp.gain, start, 0.02, 0.12, event.duration - 0.05);
    osc.connect(amp);
    amp.connect(out.input);
  });
}

/** Hace sonar un suceso de la partitura en la hora de audio `when`. */
export function playEvent(target: VoiceTarget, event: SoundEvent, when: number): void {
  switch (event.kind) {
    case "launch":
      launch(target, event, when);
      return;
    case "servo":
      servo(target, event, when);
      return;
    case "clank":
      clank(target, event, when, 1);
      return;
    case "settle":
      clank(target, event, when, 0.6);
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

/** Cambio de acabado: un toque corto con el timbre del acabado nuevo. */
export function playFinishChange(target: VoiceTarget, when: number): void {
  const out = output(target, 0, 0.2);
  const base = 520 * target.timbre.pitch;
  metal(target, out.input, when, base, 0.09, 0.5);
  metal(target, out.input, when + 0.07, base * 1.5, 0.07, 0.6);
}

/**
 * Paletas sonoras por acabado: cada acabado tiene su propio material de golpe,
 * sus texturas de movimiento, su sala (reverberación) y su registro, para que
 * se distingan con los ojos cerrados. Son datos; las voces (`voices.ts`) los
 * interpretan con las mismas piezas de síntesis.
 *
 * Todo el diseño va en registro grave y medio (60–400 Hz de cuerpo y armónicos
 * medios hasta 1–2 kHz para que se oiga en el altavoz de un teléfono), con poca
 * energía por encima de 2–3 kHz.
 */

import type { FinishId } from "@/lib/finishes/types";

/**
 * Material del golpe de encaje (y de su color en el arranque y el encaje final).
 * Ningún material está afinado: todos son impactos (transitorio de ruido, cuerpo
 * grave con caída de tono y un «clunk» de medios con resonancias inarmónicas muy
 * amortiguadas); el material cambia el carácter del ruido y la saturación:
 * - `wood`: resina o madera dura, seco;
 * - `steel`: acero pesado, clunk metálico denso;
 * - `cartoon`: golpe seco con mucha pegada;
 * - `synth`: impacto sintético filtrado;
 * - `plastic`: plástico grueso, sordo;
 * - `iron`: martillo sobre hierro, grave y sucio;
 * - `rock`: roca, retumbo sordo con chispazos.
 */
export type HitMaterial = "wood" | "steel" | "cartoon" | "synth" | "plastic" | "iron" | "rock";

/**
 * Capas del movimiento de las piezas (sustituyen al servo agudo):
 * - `hydraulic`: pistón, diente de sierra grave con ruido grave que suben poco de tono;
 * - `motor`: zumbido de motor grande con armónicos graves;
 * - `scrape`: roce metálico grave (ruido de banda estrecha que se mueve despacio);
 * - `air`: barrido de aire en graves y medios (ruido con paso bajo);
 * - `gears`: engranaje grande y lento (chasquidos graves espaciados, a ritmo constante);
 * - `ratchet`: trinquete de cuerda de juguete (clacs huecos a ritmo constante, sin acelerar);
 * - `synth`: barrido de sintetizador analógico (sierra con filtro resonante) y pulso grave;
 * - `pneumatic`: silbido neumático grave;
 * - `chain`: cadena (traqueteo metálico irregular);
 * - `fire`: rugido de fuego y crepitar.
 */
export type MotionLayerKind =
  | "hydraulic"
  | "motor"
  | "scrape"
  | "air"
  | "gears"
  | "ratchet"
  | "synth"
  | "pneumatic"
  | "chain"
  | "fire";

export interface MotionLayer {
  readonly kind: MotionLayerKind;
  /** Nivel de la capa (pico antes de la mezcla). */
  readonly level: number;
}

export interface SoundPalette {
  /** Multiplicador del registro de todas las voces (menor, más grave). */
  readonly pitch: number;
  readonly hit: HitMaterial;
  /** Texturas mientras se mueven las piezas. */
  readonly motion: readonly MotionLayer[];
  /** Envío a la reverberación (sala): poco en low-poly, mucho en metálico, industrial e infernal. */
  readonly room: number;
  /** Frecuencia de corte del paso bajo general de la paleta, en Hz (el brillo que se permite). */
  readonly cutoff: number;
  /** Saturación de los golpes grandes (0 limpio, 1 muy sucio). */
  readonly drive: number;
  /** Multiplicador del sub-grave del arranque, la subida y el impacto. */
  readonly sub: number;
  /**
   * Escala épica del acabado sobre la estructura común (1 completa): el juguete y el cómic,
   * algo más ligeros, pero sin perder el arranque, la subida ni el golpe final.
   */
  readonly scale: number;
}

export const FINISH_PALETTES: Readonly<Record<FinishId, SoundPalette>> = {
  // Limpio y suave: madera o resina, aire y un pistón discreto, poco eco.
  "low-poly-plano": {
    pitch: 1,
    hit: "wood",
    motion: [
      { kind: "air", level: 0.16 },
      { kind: "hydraulic", level: 0.08 },
    ],
    room: 0.08,
    cutoff: 2200,
    drive: 0.1,
    sub: 0.9,
    scale: 0.95,
  },
  // Acero pesado: resonancias de placa graves, motor grande, roce metálico y engranaje lento.
  "metalico-pulido": {
    pitch: 0.85,
    hit: "steel",
    motion: [
      { kind: "motor", level: 0.14 },
      { kind: "scrape", level: 0.1 },
      { kind: "gears", level: 0.12 },
    ],
    room: 0.42,
    cutoff: 2600,
    drive: 0.2,
    sub: 1,
    scale: 1,
  },
  // Dibujos animados sin bromas: golpes secos con pegada y barridos de aire rápidos.
  comic: {
    pitch: 1.05,
    hit: "cartoon",
    motion: [{ kind: "air", level: 0.22 }],
    room: 0.1,
    cutoff: 2400,
    drive: 0.45,
    sub: 1,
    scale: 0.85,
  },
  // Sintético: barridos de filtro analógico, pulsos graves y un brillo digital controlado.
  neon: {
    pitch: 0.9,
    hit: "synth",
    motion: [{ kind: "synth", level: 0.16 }],
    room: 0.3,
    cutoff: 2800,
    drive: 0.25,
    sub: 1.1,
    scale: 1,
  },
  // Plástico hueco y trinquete de cuerda, en registro medio, no agudo.
  juguete: {
    pitch: 1,
    hit: "plastic",
    motion: [
      { kind: "ratchet", level: 0.4 },
    ],
    room: 0.12,
    cutoff: 2000,
    drive: 0.05,
    sub: 0.75,
    scale: 0.8,
  },
  // Hidráulica pesada, silbido neumático grave, cadenas y martillo.
  industrial: {
    pitch: 0.8,
    hit: "iron",
    motion: [
      { kind: "hydraulic", level: 0.16 },
      { kind: "pneumatic", level: 0.08 },
      { kind: "chain", level: 0.12 },
    ],
    room: 0.38,
    cutoff: 2200,
    drive: 0.5,
    sub: 1.15,
    scale: 1,
  },
  // Retumbo muy grave, rugido de fuego y crepitar.
  infernal: {
    pitch: 0.7,
    hit: "rock",
    motion: [{ kind: "fire", level: 0.2 }],
    room: 0.45,
    cutoff: 1800,
    drive: 0.6,
    sub: 1.4,
    scale: 1,
  },
};

export const DEFAULT_PALETTE: SoundPalette = FINISH_PALETTES["low-poly-plano"];

export function paletteFor(id: FinishId): SoundPalette {
  return FINISH_PALETTES[id];
}

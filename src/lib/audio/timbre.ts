/**
 * Variación ligera del sonido por acabado: el mismo diseño sonoro con otro
 * timbre (más metálico en el metálico, de plástico en el juguete, más grave y
 * sucio en el industrial y el infernal). Son datos; las voces los leen.
 */

import type { FinishId } from "@/lib/finishes/types";

export interface Timbre {
  /** Multiplicador del tono de todas las voces. */
  readonly pitch: number;
  /**
   * Parciales del golpe metálico (razones sobre la fundamental). Inarmónicos
   * suenan a chapa; casi armónicos, a sintetizador; juntos y graves, a plástico.
   */
  readonly partials: readonly number[];
  /** Caída de los parciales del golpe, en segundos (cuánto resuena la chapa). */
  readonly ring: number;
  /** Multiplicador del brillo (frecuencias de corte de filtros). */
  readonly brightness: number;
  /** Saturación del golpe final (0 limpio, 1 muy sucio). */
  readonly drive: number;
  /** Multiplicador del sub-grave del impacto. */
  readonly sub: number;
}

export const DEFAULT_TIMBRE: Timbre = {
  pitch: 1,
  partials: [1, 2.32, 4.25, 6.63, 9.38],
  ring: 0.38,
  brightness: 1,
  drive: 0.25,
  sub: 1,
};

export const FINISH_TIMBRES: Readonly<Record<FinishId, Timbre>> = {
  "low-poly-plano": DEFAULT_TIMBRE,
  // Chapa pulida que resuena: parciales de placa, caída larga y más brillo.
  "metalico-pulido": { pitch: 1.08, partials: [1, 2.76, 5.4, 8.93, 13.34], ring: 0.8, brightness: 1.35, drive: 0.12, sub: 1 },
  // Cómic: golpes cortos y con pegada.
  comic: { pitch: 1.12, partials: [1, 2, 3.01, 4.2], ring: 0.24, brightness: 1.1, drive: 0.35, sub: 1 },
  // Neón: parciales casi armónicos (sintético) y brillo alto.
  neon: { pitch: 1.04, partials: [1, 1.5, 2, 3, 4.01], ring: 0.5, brightness: 1.3, drive: 0.15, sub: 0.95 },
  // Juguete: plástico hueco, agudo y muy amortiguado.
  juguete: { pitch: 1.35, partials: [1, 1.59, 2.14, 2.65], ring: 0.11, brightness: 0.75, drive: 0.05, sub: 0.6 },
  // Mecha industrial: hierro pesado, grave y algo sucio.
  industrial: { pitch: 0.8, partials: [1, 2.32, 4.25, 6.63, 9.1], ring: 0.55, brightness: 0.85, drive: 0.45, sub: 1.2 },
  // Infernal: oscuro, con más sub-grave y saturación.
  infernal: { pitch: 0.72, partials: [1, 2.1, 3.9, 6.3], ring: 0.6, brightness: 0.72, drive: 0.6, sub: 1.35 },
};

export function timbreFor(id: FinishId): Timbre {
  return FINISH_TIMBRES[id];
}

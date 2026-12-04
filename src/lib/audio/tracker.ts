/**
 * Planificador de sucesos de sonido: recibe el progreso de cada fotograma
 * dibujado y devuelve, en orden y una sola vez, los sucesos de la partitura
 * cuyo umbral ha cruzado desde el fotograma anterior. Un salto grande (un
 * fotograma lento) devuelve todos los que ha cruzado, en el orden en que se
 * cruzan. Es puro: no conoce Web Audio ni el reloj.
 */

import { byCrossing, crosses, type SoundEvent } from "./cues";

export class SoundEventTracker {
  private pending: SoundEvent[] = [];
  private last = 0;

  /** `true` mientras queden sucesos por sonar en el cambio en curso. */
  get active(): boolean {
    return this.pending.length > 0;
  }

  /**
   * Empieza un cambio desde el progreso `from` con su partitura. Solo quedan
   * pendientes los sucesos que están por delante de `from` en su sentido.
   */
  begin(score: readonly SoundEvent[], from: number): void {
    this.last = from;
    this.pending = score
      .filter((event) => (event.direction === 1 ? event.threshold > from : event.threshold < from))
      .sort(byCrossing);
  }

  /** Progreso de un fotograma dibujado: devuelve los sucesos que cruza, en orden. */
  update(progress: number): SoundEvent[] {
    const from = this.last;
    this.last = progress;
    const crossed: SoundEvent[] = [];
    while (this.pending.length > 0) {
      const next = this.pending[0];
      if (!next || !crosses(next, from, progress)) break;
      crossed.push(next);
      this.pending.shift();
    }
    return crossed;
  }

  /** Descarta los pendientes (diagnóstico, sonido apagado o fin del cambio). */
  reset(): void {
    this.pending = [];
  }
}

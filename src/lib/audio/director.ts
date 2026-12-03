/**
 * Director del sonido: une la partitura, el planificador y el motor.
 *
 * - `begin` al empezar un cambio (ida, vuelta o fundido con movimiento
 *   reducido), con el progreso de partida;
 * - `frame` con el progreso de cada fotograma dibujado: los sucesos cuyo umbral
 *   ha cruzado suenan entonces, nunca antes de verse;
 * - `stop` cuando el diagnóstico fija el progreso a mano.
 *
 * El planificador funciona aunque el sonido esté apagado (es puro y barato):
 * si se activa a mitad de un cambio, suena lo que queda.
 */

import type { EpicRhythm } from "@/lib/rhythm/epic";

import type { SoundEngine } from "./engine";
import { reducedMotionScore, revertScore, transformScore, type SoundDirection, type SoundEvent } from "./cues";
import { SoundEventTracker } from "./tracker";

type Window = readonly [number, number];

/** Suceso que ha sonado, para el diagnóstico. */
export interface PlayedSoundEvent {
  readonly event: SoundEvent;
  /** Progreso dibujado del fotograma en que sonó. */
  readonly progress: number;
  /** Hora de audio a la que se programó. */
  readonly when: number;
  /** Hora del reloj de audio al programarlo. */
  readonly contextTime: number;
}

export interface SoundChange {
  readonly direction: SoundDirection;
  /** Progreso al empezar el cambio. */
  readonly from: number;
  /** Ventanas temporales de las piezas del rig. */
  readonly windows: readonly Window[];
  /** Posición estéreo de cada pieza (`piecePan`), en el mismo orden que `windows`. */
  readonly pans?: readonly number[];
  readonly reducedMotion: boolean;
  readonly rhythm?: EpicRhythm;
}

export class SoundDirector {
  private readonly tracker = new SoundEventTracker();
  private onPlayed: ((played: PlayedSoundEvent) => void) | null = null;

  constructor(private readonly engine: SoundEngine) {}

  /** Diagnóstico: recibe cada suceso que suena (o nada con `null`). */
  setListener(listener: ((played: PlayedSoundEvent) => void) | null): void {
    this.onPlayed = listener;
  }

  begin(change: SoundChange): void {
    // Si el cambio anterior no había terminado (se invierte a mitad), se corta lo que sonaba.
    if (this.tracker.active) this.engine.cut();
    this.engine.beginSequence();
    const score = change.reducedMotion
      ? reducedMotionScore(change.direction)
      : change.direction === 1
        ? transformScore(change.windows, change.rhythm, change.pans)
        : revertScore(change.windows, change.rhythm, change.pans);
    this.tracker.begin(score, change.from);
  }

  frame(progress: number): void {
    const crossed = this.tracker.update(progress);
    if (crossed.length === 0) return;
    const contextTime = this.engine.currentTime;
    const whens = this.engine.play(crossed);
    if (!whens || contextTime === null || !this.onPlayed) return;
    crossed.forEach((event, i) => this.onPlayed?.({ event, progress, when: whens[i] ?? NaN, contextTime }));
  }

  stop(): void {
    this.tracker.reset();
    this.engine.cut();
  }
}

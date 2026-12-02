/**
 * Línea de tiempo de la transformación: un único tween de GSAP anima el tiempo
 * normalizado `u` y de él sale el `progress` (0–1) que leen todas las piezas.
 *
 * Reproduce el `go(target)` del núcleo común de las referencias de diseño:
 * - Ida (vehículo → robot): 3,6 s × la fracción que falta, con `remap`.
 * - Vuelta (robot → vehículo): 1,8 s × la fracción que falta, lineal.
 * - Se puede invertir a mitad de camino.
 * - Movimiento reducido: fundido corto (sale el lienzo, cambia la pose, entra).
 *
 * Tiempo real: la transformación dura lo mismo aunque el dispositivo dibuje
 * pocos fotogramas por segundo; si hace falta, salta fotogramas en lugar de
 * estirarse (ver `enableRealTimeTicker`).
 */

import gsap from "gsap";

import { clamp01 } from "@/lib/math";
import { EPIC_RHYTHM, remap, unmap, type EpicRhythm } from "@/lib/rhythm/epic";
import { restingState, toggleTarget, type TransformState } from "@/lib/transform/state";

/** Duración del fundido de salida con movimiento reducido, en segundos. */
export const REDUCED_FADE_OUT = 0.15;
/** Duración del fundido de entrada con movimiento reducido, en segundos. */
export const REDUCED_FADE_IN = 0.2;
/** Duración mínima de un tween, para que siempre haya al menos un fotograma. */
const MIN_TWEEN_DURATION = 0.05;

/**
 * Desactiva el suavizado de retrasos de GSAP (`lagSmoothing(500, 33)` por
 * defecto). Con él, un fotograma de más de 500 ms solo hace avanzar la línea de
 * tiempo 33 ms: en un dispositivo que dibuja a 2 fps los 3,6 s de la ida
 * pasarían a durar un minuto. Sin él, el tiempo de GSAP es el tiempo real y el
 * ritmo épico (`remap`, cámara lenta incluida) se aplica sobre ese tiempo real.
 *
 * El suavizado vive en el reloj global de GSAP (`gsap.ticker`), no en cada
 * línea de tiempo, así que se desactiva para toda la aplicación. El único otro
 * uso de GSAP es el destello al encajar (0,9 s), que también debe ir en tiempo
 * real.
 */
export function enableRealTimeTicker(): void {
  gsap.ticker.lagSmoothing(0);
}

export type TransformTarget = 0 | 1;

/** Sucesos de la línea de tiempo que la escena traduce en cámara y efectos. */
export interface TransformEvents {
  /** Empieza un cambio hacia `target`. */
  start?(target: TransformTarget): void;
  /** Termina un cambio: la pieza encaja (1) o el vehículo aterriza (0). */
  complete?(target: TransformTarget): void;
  /** El diagnóstico ha fijado el progreso a mano. */
  seek?(progress: number): void;
  /** Opacidad del lienzo durante el fundido de movimiento reducido. */
  fade?(opacity: number): void;
}

export class TransformController {
  /** Progreso de la transformación que leen las piezas. */
  progress = 0;
  /** `true` cuando el progreso lo fija el diagnóstico y no la línea de tiempo. */
  scrubbing = false;
  /** Movimiento reducido: fundido corto en lugar de la animación completa. */
  reducedMotion: boolean;

  private state: TransformState = "vehicle";
  private tween: gsap.core.Animation | null = null;
  private readonly driver = { u: 0 };
  private readonly fader = { opacity: 1 };
  private readonly listeners = new Set<() => void>();
  private readonly handlers = new Set<TransformEvents>();

  constructor(
    options: { reducedMotion?: boolean } = {},
    private readonly rhythm: EpicRhythm = EPIC_RHYTHM,
  ) {
    this.reducedMotion = options.reducedMotion ?? false;
    enableRealTimeTicker();
  }

  /** Suscripción para `useSyncExternalStore`. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): TransformState => this.state;

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  on(handler: TransformEvents): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  /** Acción del botón Transformar / Volver y de la barra espaciadora. */
  toggle(): void {
    this.go(toggleTarget(this.state));
  }

  go(target: TransformTarget): void {
    this.tween?.kill();
    this.scrubbing = false;
    // GSAP fija el inicio de un tween en la hora de su último tick, que puede ser
    // de hace un fotograma entero en un dispositivo lento: la animación duraría
    // menos de lo previsto. Un tick forzado lleva esa hora al instante actual.
    gsap.ticker.tick();
    this.setState(target === 1 ? "transforming" : "reverting");
    this.emit((h) => h.start?.(target));
    this.tween = this.reducedMotion ? this.fadeTo(target) : this.animateTo(target);
  }

  /** Diagnóstico: fija el progreso sin reproducir la animación. */
  seek(progress: number): void {
    this.tween?.kill();
    this.tween = null;
    this.scrubbing = true;
    this.progress = clamp01(progress);
    this.setFade(1);
    this.setState(restingState(this.progress));
    this.emit((h) => h.seek?.(this.progress));
  }

  dispose(): void {
    this.tween?.kill();
    this.tween = null;
  }

  private animateTo(target: TransformTarget): gsap.core.Animation {
    const full = target === 1 ? this.rhythm.duration : this.rhythm.durationBack;
    this.driver.u = target === 1 ? unmap(this.progress) : this.progress;
    const duration = full * Math.abs(target - this.driver.u);
    this.setFade(1);
    return gsap.to(this.driver, {
      u: target,
      duration: Math.max(duration, MIN_TWEEN_DURATION),
      ease: "none",
      onUpdate: () => {
        this.progress = target === 1 ? remap(this.driver.u) : this.driver.u;
      },
      onComplete: () => this.finish(target),
    });
  }

  private fadeTo(target: TransformTarget): gsap.core.Animation {
    return gsap
      .timeline({ onComplete: () => this.finish(target) })
      .to(this.fader, {
        opacity: 0,
        duration: REDUCED_FADE_OUT,
        ease: "power1.in",
        onUpdate: () => this.emitFade(),
      })
      .call(() => {
        this.progress = target;
      })
      .to(this.fader, {
        opacity: 1,
        duration: REDUCED_FADE_IN,
        ease: "power1.out",
        onUpdate: () => this.emitFade(),
      });
  }

  private finish(target: TransformTarget): void {
    this.progress = target;
    this.tween = null;
    this.setFade(1);
    this.setState(target === 1 ? "robot" : "vehicle");
    this.emit((h) => h.complete?.(target));
  }

  private setFade(opacity: number): void {
    this.fader.opacity = opacity;
    this.emitFade();
  }

  private emitFade(): void {
    const opacity = this.fader.opacity;
    this.emit((h) => h.fade?.(opacity));
  }

  private setState(state: TransformState): void {
    if (this.state === state) return;
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private emit(call: (handler: TransformEvents) => void): void {
    for (const handler of this.handlers) call(handler);
  }
}

/**
 * Tiempo de los avisos (guardado, cargado, borrado, sesión).
 *
 * Un aviso se muestra durante `NOTICE_DURATION_MS` contados desde que se pinta
 * en pantalla, no desde que se pide: en un dispositivo lento, con el hilo
 * principal ocupado (por ejemplo, al cargar un vehículo y compilar sus
 * materiales), el aviso no puede caducar antes de verse.
 */

/** Tiempo que se ve un aviso, en milisegundos. */
export const NOTICE_DURATION_MS = 5000;

/** Reloj del navegador (inyectable en las pruebas). */
export interface NoticeClock {
  readonly requestFrame: (callback: () => void) => number;
  readonly cancelFrame: (handle: number) => void;
  readonly setTimer: (callback: () => void, ms: number) => number;
  readonly clearTimer: (handle: number) => void;
}

export const browserNoticeClock: NoticeClock = {
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (handle) => window.cancelAnimationFrame(handle),
  setTimer: (callback, ms) => window.setTimeout(callback, ms),
  clearTimer: (handle) => window.clearTimeout(handle),
};

/**
 * Llama a `onExpire` `durationMs` después del primer pintado. El primer
 * `requestAnimationFrame` se ejecuta antes de pintar el fotograma con el
 * aviso; el segundo, cuando ese fotograma ya se ha pintado. A partir de ahí
 * cuenta el tiempo. Con la pestaña oculta no hay fotogramas y el aviso espera.
 * Devuelve la función que lo cancela.
 */
export function expireAfterPaint(clock: NoticeClock, durationMs: number, onExpire: () => void): () => void {
  let frame: number | null = null;
  let timer: number | null = null;
  frame = clock.requestFrame(() => {
    frame = clock.requestFrame(() => {
      frame = null;
      timer = clock.setTimer(() => {
        timer = null;
        onExpire();
      }, durationMs);
    });
  });
  return () => {
    if (frame !== null) clock.cancelFrame(frame);
    if (timer !== null) clock.clearTimer(timer);
    frame = null;
    timer = null;
  };
}

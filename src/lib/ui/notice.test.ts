import { describe, expect, it } from "vitest";

import { expireAfterPaint, NOTICE_DURATION_MS, type NoticeClock } from "./notice";

/** Reloj manual: los fotogramas y el tiempo solo avanzan cuando la prueba lo pide. */
function manualClock() {
  let now = 0;
  let nextHandle = 1;
  const frames = new Map<number, () => void>();
  const timers = new Map<number, { at: number; callback: () => void }>();
  const clock: NoticeClock = {
    requestFrame: (callback) => {
      const handle = nextHandle++;
      frames.set(handle, callback);
      return handle;
    },
    cancelFrame: (handle) => frames.delete(handle),
    setTimer: (callback, ms) => {
      const handle = nextHandle++;
      timers.set(handle, { at: now + ms, callback });
      return handle;
    },
    clearTimer: (handle) => timers.delete(handle),
  };
  return {
    clock,
    /** Dibuja un fotograma: ejecuta los `requestAnimationFrame` pendientes. */
    frame() {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback();
    },
    /** Avanza el tiempo y ejecuta los temporizadores vencidos. */
    advance(ms: number) {
      now += ms;
      for (const [handle, timer] of [...timers]) {
        if (timer.at <= now) {
          timers.delete(handle);
          timer.callback();
        }
      }
    },
    pendingTimers: () => timers.size,
    pendingFrames: () => frames.size,
  };
}

describe("tiempo de los avisos", () => {
  it("dura cinco segundos", () => {
    expect(NOTICE_DURATION_MS).toBe(5000);
  });

  it("no empieza a contar mientras no se pinta (hilo principal ocupado o pestaña oculta)", () => {
    const m = manualClock();
    let expired = 0;
    expireAfterPaint(m.clock, NOTICE_DURATION_MS, () => (expired += 1));
    // Pasan 20 s sin ningún fotograma: el aviso sigue visible.
    m.advance(20_000);
    expect(expired).toBe(0);
    expect(m.pendingTimers()).toBe(0);
  });

  it("cuenta desde el fotograma siguiente al primer pintado y caduca una sola vez", () => {
    const m = manualClock();
    let expired = 0;
    expireAfterPaint(m.clock, NOTICE_DURATION_MS, () => (expired += 1));
    m.frame(); // antes de pintar el aviso
    m.advance(10_000);
    expect(expired).toBe(0);
    m.frame(); // el aviso ya está pintado: empieza la cuenta
    m.advance(NOTICE_DURATION_MS - 1);
    expect(expired).toBe(0);
    m.advance(1);
    expect(expired).toBe(1);
    m.frame();
    m.advance(NOTICE_DURATION_MS * 2);
    expect(expired).toBe(1);
  });

  it("cancelar antes o durante la cuenta no lo hace caducar", () => {
    for (const framesBeforeCancel of [0, 1, 2]) {
      const m = manualClock();
      let expired = 0;
      const cancel = expireAfterPaint(m.clock, 1000, () => (expired += 1));
      for (let i = 0; i < framesBeforeCancel; i += 1) m.frame();
      cancel();
      m.frame();
      m.frame();
      m.advance(5000);
      expect(expired, `cancelado tras ${framesBeforeCancel} fotogramas`).toBe(0);
      expect(m.pendingFrames()).toBe(0);
      expect(m.pendingTimers()).toBe(0);
    }
  });
});

import { describe, expect, it } from "vitest";

import { CAR_RIG } from "@/lib/rigs/car";
import { EPIC_RHYTHM, remap } from "@/lib/rhythm/epic";

import { EYES_ON_PROGRESS, FINISH_CUES, reducedMotionCues, revertCues, SERVO_MIN_GAP, transformCues, type SoundCue } from "./cues";
import { SoundEngine } from "./engine";

const WINDOWS = CAR_RIG.parts.map((part) => part.window);
const EPSILON = 1e-6;

function times(cues: readonly SoundCue[], kind: SoundCue["kind"]): number[] {
  return cues.filter((cue) => cue.kind === kind).map((cue) => cue.at);
}

describe("partitura de la transformación", () => {
  const cues = transformCues(WINDOWS);

  it("va ordenada, empieza con el barrido y termina con el encaje a los 3,6 s", () => {
    const ats = cues.map((cue) => cue.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    expect(cues[0]).toMatchObject({ at: 0 });
    expect(times(cues, "whoosh")).toEqual([0]);
    expect(cues.at(-1)).toMatchObject({ kind: "lock" });
    expect(cues.at(-1)?.at).toBeCloseTo(EPIC_RHYTHM.duration, 9);
  });

  it("cada servo cae cuando arranca una ventana de piezas, deshaciendo el remapeo con cámara lenta", () => {
    const servos = times(cues, "servo");
    expect(servos.length).toBeGreaterThanOrEqual(5);
    for (const at of servos) {
      const progress = remap(at / EPIC_RHYTHM.duration);
      const distance = Math.min(...WINDOWS.map(([t0]) => Math.abs(t0 - progress)));
      expect(distance, `servo a ${at.toFixed(3)} s`).toBeLessThan(EPSILON);
    }
    for (let i = 1; i < servos.length; i += 1) {
      expect((servos[i] ?? 0) - (servos[i - 1] ?? 0)).toBeGreaterThanOrEqual(SERVO_MIN_GAP - EPSILON);
    }
  });

  it("los ojos suenan al final de la cámara lenta (progreso 0,92), dentro de la ida", () => {
    const [eyes] = times(cues, "eyes");
    expect(eyes).toBeDefined();
    expect(remap((eyes ?? 0) / EPIC_RHYTHM.duration)).toBeCloseTo(EYES_ON_PROGRESS, 6);
    expect(eyes ?? 0).toBeLessThan(EPIC_RHYTHM.duration);
  });

  it("si se invierte una vuelta a mitad de camino, solo suena lo que falta y el encaje llega antes", () => {
    const partial = transformCues(WINDOWS, 0.7);
    const lock = partial.find((cue) => cue.kind === "lock")?.at ?? NaN;
    expect(lock).toBeLessThan(EPIC_RHYTHM.duration);
    expect(lock).toBeGreaterThan(0);
    for (const at of times(partial, "servo")) expect(at).toBeGreaterThanOrEqual(0);
    expect(times(partial, "servo").length).toBeLessThan(times(cues, "servo").length);
  });
});

describe("partitura de la vuelta", () => {
  it("es más corta que la ida y termina aterrizando a los 1,8 s", () => {
    const cues = revertCues(WINDOWS);
    expect(cues.at(-1)).toMatchObject({ kind: "land" });
    expect(cues.at(-1)?.at).toBeCloseTo(EPIC_RHYTHM.durationBack, 9);
    expect(times(cues, "servo").length).toBeGreaterThan(0);
    expect(times(cues, "lock")).toEqual([]);
    for (const cue of cues) expect(cue.at).toBeLessThanOrEqual(EPIC_RHYTHM.durationBack + EPSILON);
  });

  it("con movimiento reducido suena un solo sonido suave al cambiar de pose", () => {
    expect(reducedMotionCues(1, 0.15)).toEqual([{ at: 0.15, kind: "eyes", pitch: 1 }]);
    expect(reducedMotionCues(0, 0.15)).toEqual([{ at: 0.15, kind: "land", pitch: 1 }]);
  });
});

/** `AudioContext` mínimo que cuenta los nodos creados (sin Web Audio en Node). */
class FakeParam {
  value = 0;
  setValueAtTime(): this {
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
}

class FakeNode {
  connect<T>(target: T): T {
    return target;
  }
}

class FakeSource extends FakeNode {
  type = "";
  buffer: unknown = null;
  loop = false;
  readonly frequency = new FakeParam();
  started = 0;
  stopped = 0;
  start(): void {
    this.started += 1;
  }
  stop(): void {
    this.stopped += 1;
  }
}

class FakeContext {
  static created = 0;
  state: "suspended" | "running" | "closed" = "suspended";
  currentTime = 0;
  sampleRate = 8000;
  readonly destination = new FakeNode();
  readonly sources: FakeSource[] = [];
  constructor() {
    FakeContext.created += 1;
  }
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: "", Q: new FakeParam(), frequency: new FakeParam() });
  }
  createOscillator() {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  createBufferSource() {
    return this.createOscillator();
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = "suspended";
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = "closed";
    return Promise.resolve();
  }
}

function fakeEngine() {
  let context: FakeContext | null = null;
  const engine = new SoundEngine(() => {
    context = new FakeContext();
    return context as unknown as AudioContext;
  });
  return { engine, context: () => context };
}

describe("motor de sonido", () => {
  it("está desactivado por defecto y no crea el AudioContext hasta que se activa", () => {
    const { engine, context } = fakeEngine();
    expect(engine.enabled).toBe(false);
    engine.playSequence(transformCues(WINDOWS));
    engine.playOneShot(FINISH_CUES);
    expect(engine.hasContext).toBe(false);
    expect(context()).toBeNull();
  });

  it("al activarlo crea un único AudioContext, lo reanuda y programa nodos para la partitura", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    engine.setEnabled(false);
    engine.setEnabled(true);
    const ctx = context();
    expect(ctx?.state).toBe("running");
    engine.playSequence(transformCues(WINDOWS));
    expect(ctx?.sources.length).toBeGreaterThan(10);
    expect(ctx?.sources.every((s) => s.started === 1)).toBe(true);
  });

  it("una partitura nueva corta la anterior; desactivarlo corta todo y suspende el contexto", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    engine.playSequence(transformCues(WINDOWS));
    const first = [...(context()?.sources ?? [])];
    engine.playSequence(revertCues(WINDOWS));
    expect(first.every((s) => s.stopped >= 1)).toBe(true);
    engine.setEnabled(false);
    expect(context()?.state).toBe("suspended");
    expect(context()?.sources.every((s) => s.stopped >= 1)).toBe(true);
    const count = context()?.sources.length;
    engine.playSequence(transformCues(WINDOWS));
    expect(context()?.sources.length).toBe(count);
  });
});

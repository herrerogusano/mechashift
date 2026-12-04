import { describe, expect, it } from "vitest";

import { BIKE_RIG } from "@/lib/rigs/bike";
import { CAR_RIG } from "@/lib/rigs/car";
import { JET_RIG } from "@/lib/rigs/jet";
import { TRUCK_RIG } from "@/lib/rigs/truck";
import { EPIC_RHYTHM, unmap } from "@/lib/rhythm/epic";
import { FINISH_IDS } from "@/lib/finishes/types";

import {
  crosses,
  EYES_ON_PROGRESS,
  FADE_THRESHOLD,
  HUSH_SECONDS,
  MIN_EVENT_GAP,
  piecePan,
  reducedMotionScore,
  revertScore,
  SLOW_MOTION_DUCK,
  START_EPSILON,
  transformScore,
  type SoundEvent,
} from "./cues";
import { SoundDirector, type PlayedSoundEvent } from "./director";
import { PLAY_LEAD, SoundEngine } from "./engine";
import { softClipCurve } from "./mixer";
import { backwardProgress, forwardProgress, simulateCycle } from "./simulate";
import { FINISH_PALETTES } from "./timbre";
import { SoundEventTracker } from "./tracker";

const EPSILON = 1e-9;
const RIGS = [CAR_RIG, BIKE_RIG, TRUCK_RIG, JET_RIG] as const;
const windowsOf = (rig: (typeof RIGS)[number]) => rig.parts.map((part) => part.window);
const CAR = windowsOf(CAR_RIG);

/** Segundo de la ida en que el progreso continuo alcanza `p`. */
const forwardTime = (p: number) => unmap(p) * EPIC_RHYTHM.duration;
/** Segundo de la vuelta en que el progreso continuo baja hasta `p`. */
const backwardTime = (p: number) => (1 - p) * EPIC_RHYTHM.durationBack;

describe("partitura de la ida", () => {
  for (const rig of RIGS) {
    describe(rig.id, () => {
      const windows = windowsOf(rig);
      const score = transformScore(windows);

      it("va en orden de umbral, con ids únicos, del arranque al impacto final en p = 1", () => {
        const thresholds = score.map((e) => e.threshold);
        expect(thresholds).toEqual([...thresholds].sort((a, b) => a - b));
        expect(new Set(score.map((e) => e.id)).size).toBe(score.length);
        expect(score[0]).toMatchObject({ kind: "launch", threshold: START_EPSILON, direction: 1 });
        expect(score.at(-1)).toMatchObject({ kind: "impact", threshold: 1 });
        for (const event of score) {
          expect(event.direction).toBe(1);
          expect(event.threshold).toBeGreaterThan(0);
          expect(event.threshold).toBeLessThanOrEqual(1);
          expect(Number.isFinite(event.duration) && event.duration > 0).toBe(true);
        }
      });

      it("un servo cuando arranca cada grupo de piezas y un golpe cuando encaja, sin dos del mismo tipo a menos de 0,14 s", () => {
        const servos = score.filter((e) => e.kind === "servo");
        const clanks = score.filter((e) => e.kind === "clank");
        expect(servos.length).toBeGreaterThanOrEqual(4);
        expect(clanks.length).toBeGreaterThanOrEqual(4);
        for (const servo of servos) {
          expect(windows.some(([t0]) => Math.abs(Math.max(START_EPSILON, t0) - servo.threshold) < EPSILON), servo.id).toBe(true);
        }
        for (const clank of clanks) expect(windows.some(([, t1]) => Math.abs(t1 - clank.threshold) < EPSILON), clank.id).toBe(true);
        for (const group of [servos, clanks]) {
          for (let i = 1; i < group.length; i += 1) {
            const gap = forwardTime(group[i]?.threshold ?? 0) - forwardTime(group[i - 1]?.threshold ?? 0);
            expect(gap).toBeGreaterThanOrEqual(MIN_EVENT_GAP - 1e-6);
          }
        }
        // Cada pieza arranca y encaja dentro de un grupo que ya ha sonado (ninguna se queda sin sonido).
        for (const [t0, t1] of windows) {
          expect(servos.some((s) => s.threshold <= Math.max(START_EPSILON, t0) + EPSILON && forwardTime(t0) - forwardTime(s.threshold) < MIN_EVENT_GAP)).toBe(true);
          expect(clanks.some((c) => c.threshold <= t1 + EPSILON && forwardTime(t1) - forwardTime(c.threshold) < MIN_EVENT_GAP)).toBe(true);
        }
      });

      it("la subida dura toda la cámara lenta y los ojos se encienden al final de ella", () => {
        const rise = score.find((e) => e.kind === "rise");
        expect(rise?.threshold).toBe(EPIC_RHYTHM.slowMotion.from);
        expect(rise?.duration).toBeCloseTo(forwardTime(EPIC_RHYTHM.slowMotion.to) - forwardTime(EPIC_RHYTHM.slowMotion.from), 6);
        expect(score.find((e) => e.kind === "eyes")?.threshold).toBe(EYES_ON_PROGRESS);
        // El retumbo del arranque dura el tramo rápido.
        expect(score[0]?.duration).toBeCloseTo(forwardTime(EPIC_RHYTHM.slowMotion.from), 6);
      });
    });
  }
});

describe("partitura de la vuelta", () => {
  const score = revertScore(CAR);

  it("baja de 1 a 0: suelta al empezar, servos y asentamientos por grupos y aterriza en p = 0", () => {
    const thresholds = score.map((e) => e.threshold);
    expect(thresholds).toEqual([...thresholds].sort((a, b) => b - a));
    expect(score[0]).toMatchObject({ kind: "release", threshold: 1 - START_EPSILON, direction: -1 });
    expect(score.at(-1)).toMatchObject({ kind: "land", threshold: 0, direction: -1 });
    expect(score.filter((e) => e.kind === "servo").length).toBeGreaterThan(2);
    expect(score.filter((e) => e.kind === "settle").length).toBeGreaterThan(2);
    expect(score.some((e) => e.kind === "impact" || e.kind === "rise")).toBe(false);
    for (const event of score.filter((e) => e.kind === "servo")) expect(CAR.some(([, t1]) => Math.abs(t1 - event.threshold) < EPSILON)).toBe(true);
    for (const event of score.filter((e) => e.kind === "settle")) expect(CAR.some(([t0]) => Math.abs(t0 - event.threshold) < EPSILON)).toBe(true);
  });

  it("con movimiento reducido, un solo sonido suave a mitad del fundido", () => {
    expect(reducedMotionScore(1)).toEqual([expect.objectContaining({ kind: "fade", threshold: FADE_THRESHOLD, direction: 1 })]);
    expect(reducedMotionScore(-1)).toEqual([expect.objectContaining({ kind: "fade", threshold: FADE_THRESHOLD, direction: -1 })]);
  });
});

/** Recorre un planificador con una lista de progresos y devuelve qué sale en cada paso. */
function drive(score: readonly SoundEvent[], from: number, progresses: readonly number[]) {
  const tracker = new SoundEventTracker();
  tracker.begin(score, from);
  let previous = from;
  const emitted: { event: SoundEvent; previous: number; progress: number }[] = [];
  for (const progress of progresses) {
    for (const event of tracker.update(progress)) emitted.push({ event, previous, progress });
    previous = progress;
  }
  return { emitted, tracker };
}

describe("planificador de sucesos (el progreso dibujado manda)", () => {
  const ida = transformScore(CAR);
  const vuelta = revertScore(CAR);

  function expectAtThreshold(emitted: ReturnType<typeof drive>["emitted"], score: readonly SoundEvent[]): void {
    // Todos, en orden y una sola vez.
    expect(emitted.map((e) => e.event.id)).toEqual(score.map((e) => e.id));
    // Cada uno en el fotograma que cruza su umbral: ni antes (el progreso ya lo ha alcanzado) ni en uno posterior.
    for (const { event, previous, progress } of emitted) {
      expect(crosses(event, previous, progress), `${event.id}: ${previous} → ${progress}`).toBe(true);
    }
  }

  it("con el progreso avanzando a 60 fotogramas por segundo, cada suceso sale una vez, en orden y al cruzar su umbral", () => {
    const frames = Array.from({ length: 217 }, (_, k) => forwardProgress((k + 1) / 60));
    expectAtThreshold(drive(ida, 0, frames).emitted, ida);
  });

  it("con saltos grandes (2 fotogramas por segundo, o de 0 a 1 de golpe) salen todos los cruzados, en orden y una sola vez", () => {
    const slow = Array.from({ length: 8 }, (_, k) => forwardProgress((k + 1) / 2));
    const { emitted } = drive(ida, 0, slow);
    expectAtThreshold(emitted, ida);
    // En cada salto salen varios a la vez, en el orden de sus umbrales.
    expect(emitted.filter((e) => e.progress === emitted[0]?.progress).length).toBeGreaterThan(1);
    expectAtThreshold(drive(ida, 0, [1]).emitted, ida);
  });

  it("no repite: un fotograma con el mismo progreso o un retroceso no vuelven a dar nada", () => {
    const { emitted } = drive(ida, 0, [0.3, 0.3, 0.25, 0.3, 0.31]);
    const ids = emitted.map((e) => e.event.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(emitted.every((e) => e.event.threshold <= 0.31)).toBe(true);
  });

  it("en la vuelta, los umbrales se cruzan bajando", () => {
    const frames = Array.from({ length: 109 }, (_, k) => backwardProgress((k + 1) / 60));
    expectAtThreshold(drive(vuelta, 1, frames).emitted, vuelta);
    expectAtThreshold(drive(vuelta, 1, [0.5, 0]).emitted, vuelta);
  });

  it("al invertir a mitad de camino solo queda lo que está por delante, y `reset` lo descarta", () => {
    const { emitted, tracker } = drive(vuelta, 0.5, [0.2, 0]);
    expect(emitted.every((e) => e.event.threshold < 0.5)).toBe(true);
    expect(emitted.at(-1)?.event.kind).toBe("land");
    tracker.begin(ida, 0.5);
    expect(tracker.active).toBe(true);
    tracker.reset();
    expect(tracker.active).toBe(false);
    expect(tracker.update(1)).toEqual([]);
  });
});

describe("ciclo simulado: el sonido no se adelanta a la imagen", () => {
  for (const fps of [60, 12, 2]) {
    it(`a ${fps} fotogramas por segundo, cada suceso suena en el primer fotograma que ya muestra su umbral`, () => {
      const hold = 1.5;
      const { events, revertAt } = simulateCycle(CAR, { fps, hold });
      const ids = (dir: 1 | -1) => events.filter((e) => e.event.direction === dir).map((e) => e.event.id);
      expect(ids(1)).toEqual(transformScore(CAR).map((e) => e.id));
      expect(ids(-1)).toEqual(revertScore(CAR).map((e) => e.id));
      for (const { time, event, progress } of events) {
        const reached = event.direction === 1 ? forwardTime(event.threshold) : revertAt + backwardTime(event.threshold);
        // No antes de que el progreso continuo alcance el umbral…
        expect(time, `${event.id} a ${fps} fps`).toBeGreaterThanOrEqual(reached - 1e-9);
        // …y como mucho un fotograma después.
        expect(time - reached, `${event.id} a ${fps} fps`).toBeLessThanOrEqual(1 / fps + 1e-9);
        // El fotograma en que suena ya muestra el umbral.
        expect(event.direction === 1 ? progress >= event.threshold : progress <= event.threshold).toBe(true);
      }
    });
  }
});

/* `AudioContext` mínimo (sin Web Audio en Node) que valida lo que se programa. */

class FakeParam {
  value = 0;
  readonly events: { kind: string; value: number; time: number }[] = [];
  constructor(private readonly context: FakeContext) {}
  private record(kind: string, value: number, time: number): this {
    if (!Number.isFinite(value) || !Number.isFinite(time)) throw new RangeError(`${kind}: valor o tiempo no finito`);
    if (time < this.context.currentTime - 1e-9) throw new RangeError(`${kind}: tiempo ${time} en el pasado`);
    this.events.push({ kind, value, time });
    return this;
  }
  setValueAtTime(value: number, time: number): this {
    return this.record("set", value, time);
  }
  linearRampToValueAtTime(value: number, time: number): this {
    return this.record("linear", value, time);
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    // Como Web Audio: una rampa exponencial hasta 0 o un valor negativo es un error.
    if (value <= 0) throw new RangeError("rampa exponencial hasta un valor no positivo");
    return this.record("exponential", value, time);
  }
  cancelScheduledValues(time: number): this {
    return this.record("cancel", 0, time);
  }
}

class FakeNode {
  readonly connections: unknown[] = [];
  constructor(protected readonly context: FakeContext) {}
  connect<T>(target: T): T {
    this.connections.push(target);
    return target;
  }
  disconnect(): void {
    this.connections.length = 0;
  }
}

class FakeSource extends FakeNode {
  type = "";
  buffer: unknown = null;
  loop = false;
  readonly frequency = new FakeParam(this.context);
  readonly detune = new FakeParam(this.context);
  readonly playbackRate = new FakeParam(this.context);
  starts: number[] = [];
  stops: number[] = [];
  start(when = 0): void {
    if (!Number.isFinite(when) || when < this.context.currentTime - 1e-9) throw new RangeError(`start en ${when}`);
    this.starts.push(when);
  }
  stop(when = 0): void {
    this.stops.push(when);
  }
}

class FakeContext {
  state: "suspended" | "running" | "closed" = "suspended";
  currentTime = 0;
  sampleRate = 8000;
  readonly destination = new FakeNode(this);
  readonly sources: FakeSource[] = [];
  readonly params: FakeParam[] = [];
  private param(): FakeParam {
    const p = new FakeParam(this);
    this.params.push(p);
    return p;
  }
  createGain() {
    return Object.assign(new FakeNode(this), { gain: this.param() });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(this), { pan: this.param() });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(this), { type: "", Q: this.param(), frequency: this.param(), gain: this.param() });
  }
  createConvolver() {
    return Object.assign(new FakeNode(this), { buffer: null as unknown });
  }
  createWaveShaper() {
    return Object.assign(new FakeNode(this), { curve: null as unknown, oversample: "none" });
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(this), {
      threshold: this.param(),
      knee: this.param(),
      ratio: this.param(),
      attack: this.param(),
      release: this.param(),
    });
  }
  createOscillator() {
    const source = new FakeSource(this);
    this.sources.push(source);
    return source;
  }
  createBufferSource() {
    return this.createOscillator();
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { duration: length / sampleRate, getChannelData: (c: number) => data[c] ?? new Float32Array(0) };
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
  let created = 0;
  let context: FakeContext | null = null;
  const engine = new SoundEngine(() => {
    created += 1;
    context = new FakeContext();
    return context as unknown as AudioContext;
  });
  return { engine, context: () => context, created: () => created };
}

describe("estructura épica de la ida", () => {
  const pans = CAR_RIG.parts.map((part) => piecePan(part.vehicle.position[0], part.robot.position[0]));
  const score = transformScore(CAR, EPIC_RHYTHM, pans);

  it("silencio dramático: el suceso `hush` llega 0,13 s antes del encaje final y los ojos terminan en él", () => {
    const hush = score.find((e) => e.kind === "hush");
    const eyes = score.find((e) => e.kind === "eyes");
    expect(hush).toBeDefined();
    expect(EPIC_RHYTHM.duration - forwardTime(hush?.threshold ?? 0)).toBeCloseTo(HUSH_SECONDS, 3);
    expect(forwardTime(EYES_ON_PROGRESS) + (eyes?.duration ?? 0)).toBeCloseTo(forwardTime(hush?.threshold ?? 0), 6);
    expect(score.at(-2)?.kind).toBe("hush");
    expect(score.at(-1)?.kind).toBe("impact");
  });

  it("durante la cámara lenta el movimiento y los encajes bajan; antes, a pleno nivel", () => {
    for (const event of score.filter((e) => e.kind === "servo" || e.kind === "clank")) {
      const expected = event.threshold >= EPIC_RHYTHM.slowMotion.from ? SLOW_MOTION_DUCK : 1;
      expect(event.intensity, event.id).toBe(expected);
    }
    expect(score.some((e) => e.intensity < 1)).toBe(true);
  });

  it("estéreo según la posición de las piezas: izquierda y derecha, dentro de ±0,85", () => {
    const groups = score.filter((e) => e.kind === "servo" || e.kind === "clank");
    expect(Math.min(...groups.map((e) => e.pan))).toBeLessThan(0);
    expect(Math.max(...groups.map((e) => e.pan))).toBeGreaterThan(0);
    for (const pan of pans) expect(Math.abs(pan)).toBeLessThanOrEqual(0.85);
    expect(piecePan(-3, -3)).toBe(-0.85);
    expect(piecePan(0, 0)).toBe(0);
  });

  it("el registro de los grupos no forma escala: no sube ni baja de forma monótona, y los grupos pesados son más graves", () => {
    const clanks = score.filter((e) => e.kind === "clank");
    const steps = clanks.slice(1).map((e, i) => Math.sign(e.pitch - (clanks[i]?.pitch ?? 0)));
    expect(new Set(steps).size).toBeGreaterThan(1);
    const heaviest = [...clanks].sort((a, b) => b.weight - a.weight)[0];
    const lightest = [...clanks].sort((a, b) => a.weight - b.weight)[0];
    expect(heaviest?.pitch ?? 0).toBeLessThan((lightest?.pitch ?? 0) * 1.15);
  });
});

describe("microgolpes del movimiento", () => {
  it("son sucesos con su propio umbral dentro del tramo de su grupo, en la ida y en la vuelta", () => {
    for (const score of [transformScore(CAR), revertScore(CAR)]) {
      const micros = score.filter((e) => e.kind === "micro");
      const servos = score.filter((e) => e.kind === "servo");
      expect(micros.length).toBeGreaterThan(servos.length);
      for (const micro of micros) {
        const group = Number(micro.id.split("-")[1]);
        const servo = servos[group - 1];
        expect(servo, micro.id).toBeDefined();
        // Después del arranque de su grupo, en el sentido del cambio.
        expect((micro.direction * (micro.threshold - (servo?.threshold ?? 0)))).toBeGreaterThan(0);
        expect(micro.threshold).toBeGreaterThan(0);
        expect(micro.threshold).toBeLessThan(1);
      }
    }
  });

  it("el registro de los primeros microgolpes no es una serie fija: cambia de un rig a otro y no siempre sube", () => {
    const firstPitches = RIGS.map((rig) =>
      transformScore(windowsOf(rig))
        .filter((e) => e.kind === "micro")
        .slice(0, 4)
        .map((e) => e.pitch),
    );
    const keys = firstPitches.map((pitches) => pitches.map((p) => p.toFixed(3)).join(","));
    expect(new Set(keys).size, "series distintas por rig").toBe(RIGS.length);
    const ascending = firstPitches.filter((pitches) => pitches.every((p, i) => i === 0 || p > (pitches[i - 1] ?? 0)));
    expect(ascending.length, "rigs con los cuatro primeros en subida").toBeLessThan(RIGS.length);
  });

  it("el planificador los emite al cruzar su umbral, no antes: con saltos grandes, solo los cruzados", () => {
    const score = transformScore(CAR);
    const micros = score.filter((e) => e.kind === "micro").sort((a, b) => a.threshold - b.threshold);
    const middle = micros[Math.floor(micros.length / 2)]?.threshold ?? 0.3;
    const { emitted } = drive(score, 0, [middle]);
    const emittedMicros = emitted.filter((e) => e.event.kind === "micro");
    expect(emittedMicros.length).toBeGreaterThan(0);
    expect(emittedMicros.length).toBeLessThan(micros.length);
    for (const { event } of emittedMicros) expect(event.threshold).toBeLessThanOrEqual(middle);
  });
});

describe("paletas sonoras por acabado", () => {
  const palettes = FINISH_IDS.map((id) => FINISH_PALETTES[id]);

  it("cada acabado tiene su propio material de golpe y su propia combinación de texturas de movimiento", () => {
    expect(new Set(palettes.map((p) => p.hit)).size).toBe(FINISH_IDS.length);
    const motions = palettes.map((p) => p.motion.map((layer) => layer.kind).sort().join("+"));
    expect(new Set(motions).size).toBe(FINISH_IDS.length);
  });

  it("registro grave: ningún paso bajo por encima de 3 kHz, registro igual o más grave que el de referencia y niveles finitos", () => {
    for (const palette of palettes) {
      expect(palette.cutoff).toBeLessThanOrEqual(3000);
      expect(palette.pitch).toBeLessThanOrEqual(1.05);
      expect(palette.motion.length).toBeGreaterThan(0);
      for (const layer of palette.motion) expect(layer.level).toBeGreaterThan(0);
    }
  });
});

describe("motor de sonido", () => {
  it("está desactivado por defecto y no crea el AudioContext hasta que se activa", () => {
    const { engine, created } = fakeEngine();
    expect(engine.enabled).toBe(false);
    expect(engine.play(transformScore(CAR))).toBeNull();
    engine.playFinishChange();
    expect(engine.hasContext).toBe(false);
    expect(created()).toBe(0);
  });

  it("al activarlo crea un único AudioContext y lo reanuda; desactivarlo lo suspende", () => {
    const { engine, context, created } = fakeEngine();
    engine.setEnabled(true);
    engine.setEnabled(false);
    expect(context()?.state).toBe("suspended");
    engine.setEnabled(true);
    expect(created()).toBe(1);
    expect(context()?.state).toBe("running");
  });

  it("cada suceso de cada partitura, con cada paleta, programa nodos válidos y nunca antes de ahora", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    ctx.currentTime = 12.5;
    for (const finish of FINISH_IDS) {
      engine.setPalette(FINISH_PALETTES[finish]);
      for (const score of [transformScore(CAR), revertScore(CAR), reducedMotionScore(1)]) {
        const whens = engine.play(score) ?? [];
        expect(whens).toHaveLength(score.length);
        for (const when of whens) expect(when).toBeGreaterThanOrEqual(ctx.currentTime + PLAY_LEAD - EPSILON);
      }
      engine.playFinishChange();
    }
    expect(ctx.sources.length).toBeGreaterThan(100);
    for (const source of ctx.sources) {
      expect(source.starts).toHaveLength(1);
      expect(source.starts[0] ?? 0).toBeGreaterThanOrEqual(ctx.currentTime);
      expect(source.stops[0] ?? 0).toBeGreaterThan(source.starts[0] ?? Infinity);
    }
    for (const param of ctx.params) for (const e of param.events) expect(e.time).toBeGreaterThanOrEqual(ctx.currentTime);
  });

  it("cortar el cambio en curso funde su bus y para sus fuentes; los sonidos de un cambio terminado siguen", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    engine.play(transformScore(CAR).slice(0, 3));
    const first = [...ctx.sources];
    engine.beginSequence();
    engine.play(revertScore(CAR).slice(0, 1));
    const second = ctx.sources.slice(first.length);
    engine.cut();
    expect(second.every((s) => s.stops.length === 2)).toBe(true);
    expect(first.every((s) => s.stops.length === 1)).toBe(true);
  });

  it("un encaje es un impacto, no una nota: un solo oscilador (el cuerpo grave), corto, y el resto ruido", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    for (const finish of FINISH_IDS) {
      engine.setPalette(FINISH_PALETTES[finish]);
      const before = ctx.sources.length;
      const clank = transformScore(CAR).find((e) => e.kind === "clank");
      if (!clank) throw new Error("sin encaje");
      engine.play([clank]);
      const created = ctx.sources.slice(before);
      const oscillators = created.filter((s) => s.buffer === null);
      expect(oscillators.length, finish).toBe(1);
      for (const osc of oscillators) expect((osc.stops[0] ?? 0) - (osc.starts[0] ?? 0), finish).toBeLessThan(0.5);
      expect(created.length - oscillators.length, `${finish}: capas de ruido`).toBeGreaterThanOrEqual(3);
    }
  });

  it("ningún suceso programa sonidos por adelantado: todas sus fuentes empiezan en los primeros 0,25 s", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    for (const event of [...transformScore(CAR), ...revertScore(CAR)]) {
      ctx.currentTime += 1;
      const before = ctx.sources.length;
      engine.play([event]);
      for (const source of ctx.sources.slice(before)) {
        expect((source.starts[0] ?? 0) - ctx.currentTime, event.id).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it("el silencio dramático baja el bus del cambio y la reverberación, y el encaje final los devuelve", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    const score = transformScore(CAR);
    const hush = score.find((e) => e.kind === "hush");
    const impact = score.find((e) => e.kind === "impact");
    if (!hush || !impact) throw new Error("sin silencio o sin encaje final");
    const before = ctx.params.length;
    engine.play([hush]);
    const ducked = ctx.params.filter((p) => p.events.some((e) => e.kind === "linear" && e.value <= 0.05));
    expect(ducked.length).toBeGreaterThanOrEqual(3);
    ctx.currentTime += 0.13;
    engine.play([impact]);
    for (const param of ducked) {
      const last = param.events.filter((e) => e.kind === "set").at(-1);
      expect(last?.value ?? 0).toBeGreaterThan(0.5);
    }
    expect(ctx.params.length).toBeGreaterThan(before);
  });

  it("la mezcla tiene limitador y recorte suave: la curva no pasa de ±1", () => {
    for (const drive of [0, 0.25, 0.6, 1]) {
      const curve = softClipCurve(drive);
      expect(Math.max(...curve)).toBeCloseTo(1, 6);
      expect(Math.min(...curve)).toBeCloseTo(-1, 6);
    }
  });
});

describe("director del sonido", () => {
  it("hace sonar cada suceso con el progreso que ya ha cruzado su umbral y en una hora de audio posterior a la actual", () => {
    const { engine, context } = fakeEngine();
    engine.setEnabled(true);
    const played: PlayedSoundEvent[] = [];
    const director = new SoundDirector(engine);
    director.setListener((p) => played.push(p));
    director.begin({ direction: 1, from: 0, windows: CAR, reducedMotion: false });
    const ctx = context();
    if (!ctx) throw new Error("sin contexto");
    for (let k = 1; k <= 30; k += 1) {
      ctx.currentTime = k / 8;
      director.frame(forwardProgress(k / 8));
    }
    expect(played.map((p) => p.event.id)).toEqual(transformScore(CAR).map((e) => e.id));
    for (const p of played) {
      expect(p.progress).toBeGreaterThanOrEqual(p.event.threshold);
      expect(p.when).toBeGreaterThanOrEqual(p.contextTime + PLAY_LEAD - EPSILON);
    }
  });

  it("con el sonido apagado no suena nada ni crea el contexto, pero si se activa a mitad suena lo que queda", () => {
    const { engine, created } = fakeEngine();
    const played: PlayedSoundEvent[] = [];
    const director = new SoundDirector(engine);
    director.setListener((p) => played.push(p));
    director.begin({ direction: 1, from: 0, windows: CAR, reducedMotion: false });
    director.frame(0.5);
    expect(created()).toBe(0);
    expect(played).toEqual([]);
    engine.setEnabled(true);
    director.frame(1);
    expect(played.length).toBeGreaterThan(0);
    expect(played.every((p) => p.event.threshold > 0.5)).toBe(true);
    expect(played.at(-1)?.event.kind).toBe("impact");
  });
});

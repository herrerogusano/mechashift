import { describe, expect, it } from "vitest";

import { TAU } from "@/lib/math";

import { createEpicCameraPath, decayShake, EPIC_RHYTHM, epicCamera, remap, unmap } from "./epic";

/** Paso del barrido de tiempo normalizado. */
const SWEEP_STEP = 0.001;
const SWEEP_STEPS = Math.round(1 / SWEEP_STEP);
const TOLERANCE = 1e-9;

/** Pendiente media de `remap` en el tramo de `u` que lleva el progreso de `pFrom` a `pTo`. */
function slopeBetween(pFrom: number, pTo: number): number {
  return (pTo - pFrom) / (unmap(pTo) - unmap(pFrom));
}

describe("ritmo épico: duraciones", () => {
  it("dura 3,6 s de vehículo a robot y 1,8 s de vuelta", () => {
    expect(EPIC_RHYTHM.duration).toBe(3.6);
    expect(EPIC_RHYTHM.durationBack).toBe(1.8);
  });
});

describe("remap", () => {
  it("cumple remap(0) = 0 y remap(1) = 1", () => {
    expect(remap(0)).toBe(0);
    expect(Math.abs(remap(1) - 1)).toBeLessThanOrEqual(TOLERANCE);
  });

  it("es monótono creciente en todo el barrido", () => {
    let previous = remap(0);
    for (let step = 1; step <= SWEEP_STEPS; step += 1) {
      const value = remap(step * SWEEP_STEP);
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThan(previous);
      previous = value;
    }
  });

  it("es continuo en los cambios de tramo", () => {
    expect(remap(0.42)).toBeCloseTo(0.66, 12);
    expect(remap(0.42 - 1e-9)).toBeCloseTo(0.66, 6);
    expect(remap(0.85)).toBeCloseTo(0.92, 12);
    expect(remap(0.85 - 1e-9)).toBeCloseTo(0.92, 6);
  });

  it("avanza más despacio entre 0,66 y 0,92 de progreso (cámara lenta) que en el tramo anterior", () => {
    const fast = slopeBetween(0, EPIC_RHYTHM.slowMotion.from);
    const slow = slopeBetween(EPIC_RHYTHM.slowMotion.from, EPIC_RHYTHM.slowMotion.to);
    expect(EPIC_RHYTHM.slowMotion).toEqual({ from: 0.66, to: 0.92 });
    expect(slow).toBeLessThan(fast);
    // Valores de la referencia: 0,66 / 0,42 frente a 0,26 / 0,43.
    expect(fast).toBeCloseTo(0.66 / 0.42, 6);
    expect(slow).toBeCloseTo(0.26 / 0.43, 6);
  });

  it("unmap es la inversa de remap", () => {
    for (const p of [0, 0.1, 0.5, 0.66, 0.8, 0.92, 0.97, 1]) {
      expect(remap(unmap(p))).toBeCloseTo(p, 7);
    }
  });
});

describe("cámara épica", () => {
  it("no produce NaN en el barrido de progreso", () => {
    for (let step = 0; step <= SWEEP_STEPS; step += 1) {
      const key = epicCamera(step * SWEEP_STEP);
      for (const value of Object.values(key)) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it("termina en contrapicado frontal: elevación negativa y giro completo", () => {
    const end = epicCamera(1);
    expect(end.turn).toBeCloseTo(1, 12);
    expect(end.el).toBeLessThan(0);
    expect(end.blend).toBe(1);
    expect(epicCamera(0).blend).toBe(0);
  });

  it("parte de la cámara del usuario y acaba en el acimut final tras girar al menos camMinTravel", () => {
    const start = { position: [8, 3, 6] as const, target: [0, 0.75, 0] as const };
    const path = createEpicCameraPath(start);
    const first = path(0);
    first.position.forEach((v, i) => expect(v).toBeCloseTo(start.position[i] ?? NaN, 9));
    expect(first.target[1]).toBeCloseTo(0.75, 12);

    const last = path(1);
    const az = Math.atan2(last.position[0] - last.target[0], last.position[2] - last.target[2]);
    const normalized = ((az - EPIC_RHYTHM.camEndAz) % TAU + TAU) % TAU;
    expect(Math.min(normalized, TAU - normalized)).toBeLessThan(1e-9);
    expect(last.position[1]).toBeLessThan(last.target[1]);

    for (let step = 0; step <= SWEEP_STEPS; step += 10) {
      const pose = path(step * SWEEP_STEP);
      for (const v of [...pose.position, ...pose.target]) expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("con la escala del encuadre de un rig más alto, el plano final es el del coche a esa escala; con 1, el de la referencia", () => {
    const start = { position: [8, 3, 6] as const, target: [0, 0.75, 0] as const };
    const reference = createEpicCameraPath(start);
    const same = createEpicCameraPath(start, EPIC_RHYTHM, 1);
    const scale = 1.08;
    const scaled = createEpicCameraPath(start, EPIC_RHYTHM, scale);
    const distance = (pose: { position: readonly number[]; target: readonly number[] }) =>
      Math.hypot(...pose.position.map((v, i) => v - (pose.target[i] ?? NaN)));
    for (let step = 0; step <= SWEEP_STEPS; step += 5) {
      const p = step * SWEEP_STEP;
      expect(same(p)).toEqual(reference(p));
    }
    // Al principio la cámara es la del usuario, con o sin escala.
    scaled(0).position.forEach((v, i) => expect(v).toBeCloseTo(start.position[i] ?? NaN, 9));
    // Al final: misma dirección, distancia y altura de mira multiplicadas por la escala.
    const end = reference(1);
    const endScaled = scaled(1);
    expect(distance(endScaled)).toBeCloseTo(distance(end) * scale, 9);
    expect(endScaled.target[1]).toBeCloseTo(end.target[1] * scale, 9);
    endScaled.position.forEach((v, i) => expect(v).toBeCloseTo((end.position[i] ?? NaN) * scale, 9));
    // El alejamiento es progresivo: nunca más cerca que la referencia ni más lejos que la escala.
    for (let step = 0; step <= SWEEP_STEPS; step += 1) {
      const p = step * SWEEP_STEP;
      const ratio = distance(scaled(p)) / distance(reference(p));
      expect(ratio).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(ratio).toBeLessThanOrEqual(scale + 1e-9);
    }
  });
});

describe("decayShake", () => {
  it("decae con el tiempo y se anula por debajo del umbral", () => {
    const start = EPIC_RHYTHM.lockShake;
    const after = decayShake(start, 0.1);
    expect(after).toBeLessThan(start);
    expect(after).toBeGreaterThan(0);
    expect(decayShake(start, 2)).toBe(0);
  });
});

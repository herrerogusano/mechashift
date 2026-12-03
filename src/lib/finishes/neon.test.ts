import { Mesh, MeshBasicMaterial, Object3D, type GridHelper } from "three";
import { describe, expect, it } from "vitest";

import { CAR_RIG } from "@/lib/rigs/car";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";
import type { TransformState } from "@/lib/transform/state";

import { createSlotMaterials, getFinish } from ".";
import {
  AMBIENT_EASE_PER_SECOND,
  ambientLevel,
  BLOOM,
  FLOOR_ROUGHNESS,
  GLASS_ROUGHNESS,
  GRID_SPEED,
  NEON_FLASH,
  PANEL_ROUGHNESS,
  TRAIL_DAMP_ACTIVE,
} from "./neon";
import type { EnvironmentFrame } from "./types";

const NEON = getFinish("neon");
const DT = 1 / 60;

function frame(state: TransformState, elapsed: number, reducedMotion = false): EnvironmentFrame {
  const parts = new Map(CAR_RIG.parts.map((part) => [part.id, new Object3D()] as const));
  return {
    dt: DT,
    elapsed,
    progress: state === "robot" ? 1 : 0.5,
    state,
    reducedMotion,
    part: (id) => parts.get(id),
    partIds: [...parts.keys()],
    anchors: { wheels: CAR_RIG.wheelPartIds, hands: CAR_RIG.handPartIds, head: CAR_RIG.headPartId },
    materials: createSlotMaterials(NEON).materials,
  };
}

/** Rejilla y anillo del suelo del entorno del neón. */
function parts(object: Object3D) {
  let grid: GridHelper | null = null;
  let ring: MeshBasicMaterial | null = null;
  object.traverse((child) => {
    if (child.type === "GridHelper") grid = child as GridHelper;
    if (child instanceof Mesh && child.material instanceof MeshBasicMaterial && child.geometry.type === "RingGeometry") ring = child.material;
  });
  if (!grid || !ring) throw new Error("Sin rejilla o anillo en el entorno del neón");
  return { grid: grid as GridHelper, ring: ring as MeshBasicMaterial };
}

/** Avanza el entorno `seconds` con un estado y devuelve lo que se ha movido la rejilla y lo que ha variado el anillo. */
function run(state: TransformState, seconds: number, reducedMotion = false, start = 0) {
  const environment = NEON.createEnvironment({ quality: "high" });
  const { grid, ring } = parts(environment.object);
  const frames = Math.round(seconds / DT);
  // Primero, el tramo de calma (las piezas ya se mueven), y después se mide.
  for (let i = 0; i < 60; i += 1) environment.update?.(frame(state, start + i * DT, reducedMotion));
  const gridFrom = grid.position.z;
  const opacities: number[] = [];
  let travelled = 0;
  let previous = grid.position.z;
  for (let i = 0; i < frames; i += 1) {
    environment.update?.(frame(state, start + 1 + i * DT, reducedMotion));
    travelled += Math.abs(((grid.position.z - previous + 1.5) % 1) - 0.5);
    previous = grid.position.z;
    opacities.push(ring.opacity);
  }
  environment.dispose();
  return { travelled, gridFrom, range: Math.max(...opacities) - Math.min(...opacities) };
}

describe("neón sin mareo", () => {
  it("en reposo, la rejilla se desplaza como en la referencia y el anillo pulsa despacio", () => {
    const { travelled, range } = run("robot", 2);
    expect(travelled).toBeCloseTo(GRID_SPEED * 2, 1);
    expect(range).toBeGreaterThan(0.4);
  });

  it("mientras las piezas se mueven (cámara épica), la rejilla se para y el anillo deja de pulsar", () => {
    const { travelled, range } = run("transforming", EPIC_RHYTHM.duration - 1);
    expect(travelled).toBeLessThan(0.01);
    expect(range).toBeLessThan(0.01);
  });

  it("con movimiento reducido, ni se desplaza ni pulsa, tampoco en reposo", () => {
    const { travelled, range } = run("robot", 2, true);
    expect(travelled).toBe(0);
    expect(range).toBe(0);
  });

  it("el movimiento ambiental se para y vuelve suave, en 1/4 s aproximadamente", () => {
    let level = 1;
    for (let i = 0; i < Math.round(60 / AMBIENT_EASE_PER_SECOND); i += 1) level = ambientLevel(level, true, false, DT);
    expect(level).toBeLessThan(0.4);
    expect(level).toBeGreaterThan(0.2);
    expect(ambientLevel(0.5, false, true, DT)).toBe(0);
    expect(ambientLevel(0, false, false, 10)).toBe(1);
  });

  it("estela corta, suelo menos pulido y destello más suave que la referencia", () => {
    expect(TRAIL_DAMP_ACTIVE).toBeLessThan(0.8);
    expect(FLOOR_ROUGHNESS).toBeGreaterThan(0.25);
    // Chapa y cristales menos pulidos (sin brillos de un solo fotograma) y resplandor más bajo y más ancho.
    expect(PANEL_ROUGHNESS).toBeGreaterThan(0.35);
    expect(GLASS_ROUGHNESS).toBeGreaterThan(0.1);
    expect(BLOOM.strength).toBeLessThan(0.72);
    expect(BLOOM.radius).toBeGreaterThan(0.5);
    expect(NEON.effects.flash).toBe(NEON_FLASH);
    expect(NEON_FLASH.peakOpacity).toBeLessThan(EPIC_RHYTHM.flash.peakOpacity / 2);
    // Los demás acabados conservan el destello del ritmo épico.
    for (const id of ["low-poly-plano", "metalico-pulido", "comic", "juguete", "industrial", "infernal"] as const) {
      expect(getFinish(id).effects.flash).toBeUndefined();
    }
  });
});

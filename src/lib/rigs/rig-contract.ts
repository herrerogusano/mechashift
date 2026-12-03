/**
 * Contrato común de los rigs, para las pruebas unitarias (G4, CA2, CA2b y CA3
 * de las tareas de los vehículos). Registra con Vitest las mismas
 * comprobaciones para cualquier rig: así el camión y el caza (y los que
 * vengan) se prueban igual, sin copiar cada prueba.
 *
 * Solo lo importan los archivos `*.test.ts`; la aplicación no lo usa.
 */

import { describe, expect, it } from "vitest";

import { power2InOut } from "@/lib/easing";
import { FINISH_IDS, getFinish } from "@/lib/finishes";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";

import { legJoint, lowestRobotPoint, partBounds, robotAboveGround } from "./contact";
import { applyKit } from "./kit";
import { poseAt } from "./pose";
import { COLOR_SLOTS, type PartPose, type Rig, type RigPart } from "./types";

/** Tolerancia numérica al comparar poses calculadas con las declaradas. */
const POSE_TOLERANCE = 1e-9;
/** Paso del barrido de progreso. */
const SWEEP_STEP = 0.01;
const SWEEP_STEPS = Math.round(1 / SWEEP_STEP);
/** Recorrido mínimo de cada pieza entre vehículo y robot: todas se ven viajar. */
const MIN_TRAVEL = 0.3;
/** Escala mínima de una pieza en cualquiera de sus poses: nada aparece ni desaparece por escala. */
const MIN_SCALE = 0.4;
/** El vehículo apoya en el suelo: su punto más bajo está a esta distancia de y = 0 como mucho. */
const GROUND_TOLERANCE = 1e-6;

const SLOW_FROM = EPIC_RHYTHM.slowMotion.from;
const SLOW_TO = EPIC_RHYTHM.slowMotion.to;

export type LegJoint = readonly [upper: string, lower: string, name: string];

export interface RigContract {
  readonly rig: Rig;
  /** Piezas centrales y parejas laterales que debe tener. */
  readonly centerParts: number;
  readonly sidePairs: number;
  /** Piezas que completan la cabeza en el tramo lento (las demás forman el cuerpo, montado antes). */
  readonly headPartIds: readonly string[];
  /** Pieza del pecho: la cabeza termina por encima de ella. */
  readonly chestPartId: string;
  /** Cadera, rodilla y tobillo de los dos lados. */
  readonly legJoints: readonly LegJoint[];
  /** Altura máxima del robot (la del encuadre, con su `cameraScale`). */
  readonly maxRobotHeight: number;
  /** Piezas con luces (faros, pilotos o luces de navegación) que tiñe la zona Luces. */
  readonly lightPartIds: readonly string[];
}

function poseValues(pose: PartPose): number[] {
  return [...pose.position, ...pose.rotation, pose.scale];
}

function expectPoseClose(actual: PartPose, expected: PartPose): void {
  const a = poseValues(actual);
  const e = poseValues(expected);
  expect(a).toHaveLength(e.length);
  a.forEach((value, i) => {
    expect(Math.abs(value - (e[i] ?? Number.NaN))).toBeLessThanOrEqual(POSE_TOLERANCE);
  });
}

function partOf(rig: Rig, id: string): RigPart {
  const part = rig.parts.find((p) => p.id === id);
  if (!part) throw new Error(`No existe la pieza «${id}»`);
  return part;
}

/** Altura del robot: el punto más alto de todas sus piezas en pose de robot. */
export function robotHeight(rig: Rig): number {
  return Math.max(...rig.parts.map((part) => partBounds(part).max[1]));
}

/** Anchura del robot: distancia entre los puntos extremos en X en pose de robot. */
export function robotWidth(rig: Rig, ids?: ReadonlySet<string>): number {
  const parts = ids ? rig.parts.filter((p) => ids.has(p.id)) : rig.parts;
  const bounds = parts.map((part) => partBounds(part));
  return Math.max(...bounds.map((b) => b.max[0])) - Math.min(...bounds.map((b) => b.min[0]));
}

const EASINGS = [
  ["curva por defecto", undefined],
  ["curva del acabado low-poly (power2.inOut)", power2InOut],
] as const;

/** Registra las pruebas del contrato común para un rig. */
export function describeRigContract(name: string, contract: RigContract): void {
  const { rig } = contract;
  const parts = rig.parts.map((part) => [part.id, part] as const);
  const headGroup: ReadonlySet<string> = new Set(contract.headPartIds);

  describe(`contrato del rig: ${name}`, () => {
    it(`tiene ${contract.centerParts} piezas centrales y ${contract.sidePairs} parejas laterales, con ids únicos`, () => {
      expect(rig.parts.filter((p) => p.side === 0)).toHaveLength(contract.centerParts);
      expect(rig.parts).toHaveLength(contract.centerParts + contract.sidePairs * 2);
      const ids = rig.parts.map((part) => part.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("la cabeza lleva los ojos; ruedas, manos, cabeza y articulaciones apuntan a piezas que existen", () => {
      const ids = new Set(rig.parts.map((part) => part.id));
      expect(partOf(rig, rig.headPartId).shapes.some((s) => s.slot === "eyes")).toBe(true);
      // Solo la cabeza lleva ojos: la luz de los ojos sale de ella.
      expect(rig.parts.filter((p) => p.shapes.some((s) => s.slot === "eyes")).map((p) => p.id)).toEqual([rig.headPartId]);
      for (const id of [...rig.wheelPartIds, ...rig.handPartIds, ...contract.headPartIds, contract.chestPartId]) {
        expect(ids.has(id), id).toBe(true);
      }
      expect(rig.wheelPartIds.length).toBeGreaterThan(0);
      expect(rig.handPartIds).toHaveLength(2);
      expect(rig.lockJoints.length).toBeGreaterThan(0);
      expect(Number.isFinite(rig.cameraScale)).toBe(true);
      expect(rig.cameraScale).toBeGreaterThanOrEqual(1);
    });

    it("solo usa ranuras de color conocidas, y las luces (zona Luces) están en la ranura glow", () => {
      for (const part of rig.parts) {
        expect(COLOR_SLOTS).toContain(part.slot);
        for (const s of part.shapes) if (s.slot) expect(COLOR_SLOTS).toContain(s.slot);
      }
      for (const id of contract.lightPartIds) {
        const part = partOf(rig, id);
        expect(part.slot === "glow" || part.shapes.some((s) => s.slot === "glow"), id).toBe(true);
      }
      // Las siete ranuras aparecen en el rig: cada zona de color tiñe algo.
      const used = new Set(rig.parts.flatMap((part) => [part.slot, ...part.shapes.map((s) => s.slot ?? part.slot)]));
      expect([...used].sort()).toEqual([...COLOR_SLOTS].sort());
    });

    it.each(parts)("%s: tiene pose de vehículo y de robot completas y finitas", (_id, part) => {
      for (const pose of [part.vehicle, part.robot]) {
        expect(pose.position).toHaveLength(3);
        expect(pose.rotation).toHaveLength(3);
        for (const value of poseValues(pose)) expect(Number.isFinite(value)).toBe(true);
        expect(pose.scale).toBeGreaterThan(0);
      }
    });

    it.each(parts)("%s: ventana dentro de [0, 1] con t0 < t1", (_id, part) => {
      const [t0, t1] = part.window;
      expect(t0).toBeGreaterThanOrEqual(0);
      expect(t1).toBeLessThanOrEqual(1);
      expect(t0).toBeLessThan(t1);
    });

    it("todas las piezas viajan entre vehículo y robot (ninguna aparece ni desaparece por escala)", () => {
      for (const part of rig.parts) {
        const [a, b] = [part.vehicle.position, part.robot.position];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), part.id).toBeGreaterThan(MIN_TRAVEL);
        expect(part.vehicle.scale, part.id).toBeGreaterThanOrEqual(MIN_SCALE);
        expect(part.robot.scale, part.id).toBeGreaterThanOrEqual(MIN_SCALE);
      }
    });

    it("refleja las piezas laterales en el plano X = 0", () => {
      for (const right of rig.parts.filter((p) => p.side === 1)) {
        const left = partOf(rig, `${right.baseId}L`);
        expect(left.side).toBe(-1);
        expect(left.vehicle.position).toEqual([-right.vehicle.position[0], right.vehicle.position[1], right.vehicle.position[2]]);
        expect(left.robot.position).toEqual([-right.robot.position[0], right.robot.position[1], right.robot.position[2]]);
        expect(left.robot.rotation).toEqual([right.robot.rotation[0], -right.robot.rotation[1], -right.robot.rotation[2]]);
        expect(right.id).toBe(`${right.baseId}R`);
      }
    });

    describe.each(EASINGS)("poseAt con %s", (_name, easing) => {
      it.each(parts)("%s: poseAt(0) es la pose de vehículo y poseAt(1) la de robot", (_id, part) => {
        expectPoseClose(poseAt(part, 0, easing), part.vehicle);
        expectPoseClose(poseAt(part, 1, easing), part.robot);
      });

      it("no produce NaN ni infinitos en un barrido de 0 a 1 con paso 0,01", () => {
        for (const part of rig.parts) {
          for (let step = 0; step <= SWEEP_STEPS; step += 1) {
            const progress = step * SWEEP_STEP;
            for (const value of poseValues(poseAt(part, progress, easing))) {
              expect(Number.isFinite(value), `${part.id} en p = ${progress.toFixed(2)}`).toBe(true);
            }
          }
        }
      });
    });

    describe("secuencia con el ritmo épico", () => {
      it("el cuerpo está montado antes del tramo lento: toda pieza que no es de la cabeza termina en 0,66 o antes", () => {
        const body = rig.parts.filter((part) => !headGroup.has(part.id));
        expect(body).toHaveLength(rig.parts.length - contract.headPartIds.length);
        for (const part of body) expect(part.window[1], part.id).toBeLessThanOrEqual(SLOW_FROM);
        for (const part of body) expectPoseClose(poseAt(part, SLOW_FROM), part.robot);
      });

      it("la cabeza (con los ojos) sube dentro del tramo lento, entre 0,66 y 0,92", () => {
        const head = partOf(rig, rig.headPartId);
        expect(headGroup.has(head.id)).toBe(true);
        expect(head.window[0]).toBeGreaterThanOrEqual(SLOW_FROM);
        expect(head.window[1]).toBeLessThanOrEqual(SLOW_TO);
      });

      it("las piezas que completan la cabeza terminan dentro del tramo lento (después de 0,66 y no después de 0,92)", () => {
        for (const id of contract.headPartIds) {
          const part = partOf(rig, id);
          expect(part.window[1], id).toBeGreaterThan(SLOW_FROM);
          expect(part.window[1], id).toBeLessThanOrEqual(SLOW_TO);
        }
      });

      it("la cabeza sube: en el vehículo va oculta y pequeña, y en el robot queda sobre el pecho", () => {
        const head = partOf(rig, rig.headPartId);
        expect(head.vehicle.scale).toBeLessThan(head.robot.scale);
        expect(head.vehicle.scale).toBeLessThanOrEqual(0.5);
        const chest = partBounds(partOf(rig, contract.chestPartId));
        expect(partBounds(head).min[1]).toBeGreaterThan(chest.max[1] - 0.1);
      });
    });

    describe("robot de pie: articulaciones de las piernas y suelo (cajas de las piezas en pose de robot)", () => {
      it.each(contract.legJoints.map(([upper, lower, jointName]) => [jointName, upper, lower] as const))(
        "%s: la pieza de arriba apoya en la de abajo, sin hueco y sin atravesarla",
        (_name, upperId, lowerId) => {
          const joint = legJoint(rig.parts, upperId, lowerId);
          // Una sobre otra vistas desde arriba, con un hueco de JOINT_GAP_TOLERANCE como mucho y sin
          // meterse en la de abajo más de la mitad de su alto.
          expect(joint.overlapsInPlan).toBe(true);
          expect(joint.gap).toBeLessThanOrEqual(0.02 + 1e-9);
          expect(joint.gap).toBeGreaterThanOrEqual(-joint.maxOverlap - 1e-9);
          expect(joint.ok).toBe(true);
        },
      );

      it("cubre cadera, rodilla y tobillo en los dos lados", () => {
        expect(contract.legJoints.map(([, , jointName]) => jointName).sort()).toEqual(
          ["cadera L", "cadera R", "rodilla L", "rodilla R", "tobillo L", "tobillo R"],
        );
      });

      it.each(["sin kit", ...FINISH_IDS] as const)("ninguna pieza queda por debajo del suelo en pose de robot (%s)", (finishId) => {
        const kitted = finishId === "sin kit" ? rig : applyKit(rig, getFinish(finishId).kits[rig.id] ?? []);
        const lowest = lowestRobotPoint(kitted.parts);
        expect(robotAboveGround(kitted.parts), `${lowest.id} en y = ${lowest.y.toFixed(4)}`).toBe(true);
      });

      it(`el robot cabe en su encuadre: mide menos de ${contract.maxRobotHeight} de alto`, () => {
        expect(robotHeight(rig)).toBeLessThan(contract.maxRobotHeight);
      });
    });

    it.each(["sin kit", ...FINISH_IDS] as const)("el vehículo apoya en el suelo, sin nada por debajo (%s)", (finishId) => {
      const kitted = finishId === "sin kit" ? rig : applyKit(rig, getFinish(finishId).kits[rig.id] ?? []);
      const lowest = Math.min(...kitted.parts.map((part) => partBounds(part, part.vehicle).min[1]));
      expect(Math.abs(lowest)).toBeLessThanOrEqual(GROUND_TOLERANCE);
    });
  });
}

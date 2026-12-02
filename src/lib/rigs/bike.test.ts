import { describe, expect, it } from "vitest";

import { power2InOut } from "@/lib/easing";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";

import { BIKE_HEAD_PART_IDS, BIKE_LEG_JOINTS, BIKE_RIG } from "./bike";
import { JOINT_GAP_TOLERANCE, legJoint, lowestRobotPoint, robotAboveGround } from "./contact";
import { poseAt } from "./pose";
import { COLOR_SLOTS, type PartPose } from "./types";

/** Tolerancia numérica al comparar poses calculadas con las declaradas. */
const POSE_TOLERANCE = 1e-9;
/** Paso del barrido de progreso. */
const SWEEP_STEP = 0.01;
const SWEEP_STEPS = Math.round(1 / SWEEP_STEP);
/** Tramo lento del ritmo épico: el cuerpo está montado al empezar y la cabeza sube dentro. */
const SLOW_FROM = EPIC_RHYTHM.slowMotion.from;
const SLOW_TO = EPIC_RHYTHM.slowMotion.to;
/** Altura máxima del robot (la del coche, con margen): el encuadre de robot es el mismo. */
const MAX_ROBOT_HEIGHT = 4.6;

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

const EASINGS = [
  ["curva por defecto", undefined],
  ["curva del acabado low-poly (power2.inOut)", power2InOut],
] as const;

const PARTS = BIKE_RIG.parts.map((part) => [part.id, part] as const);
const HEAD_GROUP: ReadonlySet<string> = new Set(BIKE_HEAD_PART_IDS);

describe("rig de la moto", () => {
  it("tiene 31 piezas: 13 centrales y 9 parejas laterales", () => {
    expect(BIKE_RIG.id).toBe("bike");
    expect(BIKE_RIG.parts.filter((p) => p.side === 0)).toHaveLength(13);
    expect(BIKE_RIG.parts).toHaveLength(13 + 9 * 2);
  });

  it("tiene ids de pieza únicos", () => {
    const ids = BIKE_RIG.parts.map((part) => part.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("la cabeza lleva los ojos; ruedas, manos y articulaciones apuntan a piezas que existen", () => {
    const ids = new Set(BIKE_RIG.parts.map((part) => part.id));
    const head = BIKE_RIG.parts.find((part) => part.id === BIKE_RIG.headPartId);
    expect(head?.shapes.some((s) => s.slot === "eyes")).toBe(true);
    expect(BIKE_RIG.wheelPartIds).toEqual(["wheelF", "wheelR"]);
    expect(BIKE_RIG.handPartIds).toEqual(["gripR", "gripL"]);
    for (const id of [...BIKE_RIG.wheelPartIds, ...BIKE_RIG.handPartIds, ...BIKE_HEAD_PART_IDS]) expect(ids.has(id), id).toBe(true);
    expect(BIKE_RIG.lockJoints.length).toBeGreaterThan(0);
  });

  it("solo usa ranuras de color conocidas, y faro, piloto y ojos van en las ranuras de la zona Luces", () => {
    for (const part of BIKE_RIG.parts) {
      expect(COLOR_SLOTS).toContain(part.slot);
      for (const s of part.shapes) if (s.slot) expect(COLOR_SLOTS).toContain(s.slot);
    }
    expect(BIKE_RIG.parts.find((p) => p.id === "headlight")?.slot).toBe("glow");
    expect(BIKE_RIG.parts.find((p) => p.id === "taillight")?.slot).toBe("glow");
  });

  it.each(PARTS)("%s: tiene pose de vehículo y de robot completas y finitas", (_id, part) => {
    for (const pose of [part.vehicle, part.robot]) {
      expect(pose.position).toHaveLength(3);
      expect(pose.rotation).toHaveLength(3);
      for (const value of poseValues(pose)) expect(Number.isFinite(value)).toBe(true);
      expect(pose.scale).toBeGreaterThan(0);
    }
  });

  it.each(PARTS)("%s: ventana dentro de [0, 1] con t0 < t1", (_id, part) => {
    const [t0, t1] = part.window;
    expect(t0).toBeGreaterThanOrEqual(0);
    expect(t1).toBeLessThanOrEqual(1);
    expect(t0).toBeLessThan(t1);
  });

  it("todas las piezas se desplazan entre vehículo y robot (ninguna aparece ni desaparece por escala)", () => {
    for (const part of BIKE_RIG.parts) {
      const [a, b] = [part.vehicle.position, part.robot.position];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), part.id).toBeGreaterThan(0.3);
      expect(part.vehicle.scale, part.id).toBeGreaterThanOrEqual(0.4);
      expect(part.robot.scale, part.id).toBeGreaterThanOrEqual(0.4);
    }
  });

  describe.each(EASINGS)("poseAt con %s", (_name, easing) => {
    it.each(PARTS)("%s: poseAt(0) es la pose de vehículo y poseAt(1) la de robot", (_id, part) => {
      expectPoseClose(poseAt(part, 0, easing), part.vehicle);
      expectPoseClose(poseAt(part, 1, easing), part.robot);
    });

    it("no produce NaN ni infinitos en un barrido de 0 a 1 con paso 0,01", () => {
      for (const part of BIKE_RIG.parts) {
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
      const body = BIKE_RIG.parts.filter((part) => !HEAD_GROUP.has(part.id));
      expect(body).toHaveLength(BIKE_RIG.parts.length - BIKE_HEAD_PART_IDS.length);
      for (const part of body) expect(part.window[1], part.id).toBeLessThanOrEqual(SLOW_FROM);
      // Y en p = 0,66 cada pieza del cuerpo está ya en su pose de robot.
      for (const part of body) expectPoseClose(poseAt(part, SLOW_FROM), part.robot);
    });

    it("la cabeza (con los ojos) sube dentro del tramo lento, entre 0,66 y 0,92", () => {
      const head = BIKE_RIG.parts.find((part) => part.id === BIKE_RIG.headPartId);
      expect(head?.window[0]).toBeGreaterThanOrEqual(SLOW_FROM);
      expect(head?.window[1]).toBeGreaterThan(SLOW_FROM);
      expect(head?.window[1]).toBeLessThanOrEqual(SLOW_TO);
    });

    it("las piezas que completan la cabeza terminan dentro del tramo lento (después de 0,66 y no después de 0,92)", () => {
      for (const id of BIKE_HEAD_PART_IDS) {
        const part = BIKE_RIG.parts.find((p) => p.id === id);
        expect(part?.window[1], id).toBeGreaterThan(SLOW_FROM);
        expect(part?.window[1], id).toBeLessThanOrEqual(SLOW_TO);
      }
    });

    it("la cabeza sube: en la moto va oculta y pequeña (cuadro de mandos) y en el robot es la pieza más alta con los ojos", () => {
      const head = BIKE_RIG.parts.find((part) => part.id === BIKE_RIG.headPartId);
      expect(head?.vehicle.scale).toBeLessThan(0.5);
      expect(head?.robot.scale).toBe(1);
      const torso = BIKE_RIG.parts.find((part) => part.id === "tank");
      expect(head?.robot.position[1]).toBeGreaterThan((torso?.robot.position[1] ?? Infinity) + 0.5);
    });
  });

  it("vehículo con forma de moto: dos ruedas en línea, apoyadas en el suelo, y faro delante", () => {
    const wheels = BIKE_RIG.wheelPartIds.map((id) => BIKE_RIG.parts.find((p) => p.id === id));
    for (const wheel of wheels) {
      expect(wheel?.vehicle.position[0]).toBe(0);
      expect(wheel?.vehicle.position[1]).toBeCloseTo(0.6, 9);
    }
    const headlight = BIKE_RIG.parts.find((p) => p.id === "headlight");
    const maxZ = Math.max(...BIKE_RIG.parts.filter((p) => p.side === 0 && p.slot !== "tire").map((p) => p.vehicle.position[2]));
    expect(headlight?.vehicle.position[2]).toBe(maxZ);
  });

  it("robot de pie: pies en el suelo, faro en el pecho y altura como la del coche", () => {
    const feet = BIKE_RIG.parts.filter((p) => p.baseId === "bellyPan");
    for (const foot of feet) expect(foot.robot.position[1]).toBeLessThan(0.15);
    const headlight = BIKE_RIG.parts.find((p) => p.id === "headlight");
    const chest = BIKE_RIG.parts.find((p) => p.id === "tank");
    expect(Math.abs((headlight?.robot.position[1] ?? 0) - (chest?.robot.position[1] ?? 0))).toBeLessThan(0.3);
    const top = Math.max(...BIKE_RIG.parts.map((p) => p.robot.position[1]));
    expect(top).toBeLessThan(MAX_ROBOT_HEIGHT);
  });

  describe("articulaciones de las piernas del robot (cajas de las piezas en pose de robot)", () => {
    it.each(BIKE_LEG_JOINTS.map(([upper, lower, name]) => [name, upper, lower] as const))(
      "%s: la pieza de arriba apoya en la de abajo, sin hueco y sin atravesarla",
      (_name, upperId, lowerId) => {
        const joint = legJoint(BIKE_RIG.parts, upperId, lowerId);
        // Una sobre otra vistas desde arriba, con el borde inferior de la de arriba como mucho a
        // JOINT_GAP_TOLERANCE del superior de la de abajo, y sin meterse en la de abajo más de la
        // mitad de su alto (el tobillo entra en el pie como en una bota, pero no lo atraviesa).
        expect(joint.overlapsInPlan).toBe(true);
        expect(joint.gap).toBeLessThanOrEqual(JOINT_GAP_TOLERANCE);
        expect(joint.gap).toBeGreaterThanOrEqual(-joint.maxOverlap);
        expect(joint.maxOverlap).toBeCloseTo(joint.lowerHeight / 2, 12);
      },
    );

    it("ninguna pieza del robot queda por debajo del suelo (y = 0)", () => {
      const lowest = lowestRobotPoint(BIKE_RIG.parts);
      expect(robotAboveGround(BIKE_RIG.parts), `${lowest.id} en y = ${lowest.y}`).toBe(true);
    });

    it("cubre cadera, rodilla y tobillo en los dos lados", () => {
      expect(BIKE_LEG_JOINTS.map(([, , name]) => name).sort()).toEqual(
        ["cadera L", "cadera R", "rodilla L", "rodilla R", "tobillo L", "tobillo R"],
      );
    });
  });

  it("refleja las piezas laterales en el plano X = 0", () => {
    const right = BIKE_RIG.parts.find((part) => part.id === "exhaustR");
    const left = BIKE_RIG.parts.find((part) => part.id === "exhaustL");
    expect(left?.vehicle.position).toEqual([-(right?.vehicle.position[0] ?? NaN), right?.vehicle.position[1], right?.vehicle.position[2]]);
    expect(left?.robot.rotation).toEqual([right?.robot.rotation[0], -(right?.robot.rotation[1] ?? NaN), -(right?.robot.rotation[2] ?? NaN)]);
    expect(left?.baseId).toBe("exhaust");
  });
});

import { describe, expect, it } from "vitest";

import { power2InOut } from "@/lib/easing";

import { CAR_RIG } from "./car";
import { JOINT_GAP_TOLERANCE, legJoint, lowestRobotPoint, robotAboveGround } from "./contact";
import { poseAt } from "./pose";
import { COLOR_SLOTS, type PartPose } from "./types";

/** Tolerancia numérica al comparar poses calculadas con las declaradas. */
const POSE_TOLERANCE = 1e-9;
/** Paso del barrido de progreso. */
const SWEEP_STEP = 0.01;
const SWEEP_STEPS = Math.round(1 / SWEEP_STEP);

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

describe("rig del coche", () => {
  it("tiene las 31 piezas de la referencia (9 centrales y 11 parejas laterales)", () => {
    expect(CAR_RIG.parts).toHaveLength(9 + 11 * 2);
  });

  it("tiene ids de pieza únicos", () => {
    const ids = CAR_RIG.parts.map((part) => part.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("incluye la cabeza con los ojos, que la escena usa para la luz de los ojos", () => {
    const head = CAR_RIG.parts.find((part) => part.id === CAR_RIG.headPartId);
    expect(head).toBeDefined();
    expect(head?.shapes.some((s) => s.slot === "eyes")).toBe(true);
  });

  it("solo usa ranuras de color conocidas", () => {
    for (const part of CAR_RIG.parts) {
      expect(COLOR_SLOTS).toContain(part.slot);
      for (const s of part.shapes) {
        if (s.slot) expect(COLOR_SLOTS).toContain(s.slot);
      }
    }
  });

  it.each(CAR_RIG.parts.map((part) => [part.id, part] as const))(
    "%s: tiene pose de vehículo y de robot completas y finitas",
    (_id, part) => {
      for (const pose of [part.vehicle, part.robot]) {
        expect(pose.position).toHaveLength(3);
        expect(pose.rotation).toHaveLength(3);
        for (const value of poseValues(pose)) expect(Number.isFinite(value)).toBe(true);
        expect(pose.scale).toBeGreaterThan(0);
      }
    },
  );

  it.each(CAR_RIG.parts.map((part) => [part.id, part] as const))(
    "%s: ventana dentro de [0, 1] con t0 < t1",
    (_id, part) => {
      const [t0, t1] = part.window;
      expect(t0).toBeGreaterThanOrEqual(0);
      expect(t1).toBeLessThanOrEqual(1);
      expect(t0).toBeLessThan(t1);
    },
  );

  it("todas las piezas cambian de pose entre vehículo y robot", () => {
    const moving = CAR_RIG.parts.filter(
      (part) => poseValues(part.vehicle).some((v, i) => v !== poseValues(part.robot)[i]),
    );
    expect(moving).toHaveLength(CAR_RIG.parts.length);
  });

  describe.each(EASINGS)("poseAt con %s", (_name, easing) => {
    it.each(CAR_RIG.parts.map((part) => [part.id, part] as const))(
      "%s: poseAt(0) es la pose de vehículo y poseAt(1) la de robot",
      (_id, part) => {
        expectPoseClose(poseAt(part, 0, easing), part.vehicle);
        expectPoseClose(poseAt(part, 1, easing), part.robot);
      },
    );

    it("no produce NaN ni infinitos en un barrido de 0 a 1 con paso 0,01", () => {
      for (const part of CAR_RIG.parts) {
        for (let step = 0; step <= SWEEP_STEPS; step += 1) {
          const progress = step * SWEEP_STEP;
          for (const value of poseValues(poseAt(part, progress, easing))) {
            expect(Number.isFinite(value), `${part.id} en p = ${progress.toFixed(2)}`).toBe(true);
          }
        }
      }
    });
  });

  describe("articulaciones de las piernas del robot (cajas de las piezas en pose de robot)", () => {
    /**
     * Cadera (pelvis → muslo, el estribo trasero), rodilla (muslo → espinilla, la
     * aleta trasera) y tobillo (espinilla → pie, la mitad del parachoques), con los
     * valores de la referencia. El tobillo queda a 0,02 (el límite de hueco): un
     * filo, no un hueco a la vista.
     */
    const joints = (["R", "L"] as const).flatMap((side) => [
      ["pelvis", `sillR${side}`, `cadera ${side}`],
      [`sillR${side}`, `quarter${side}`, `rodilla ${side}`],
      [`quarter${side}`, `bumper${side}`, `tobillo ${side}`],
    ] as const);

    it.each(joints.map(([upper, lower, name]) => [name, upper, lower] as const))(
      "%s: la pieza de arriba apoya en la de abajo, sin hueco y sin atravesarla",
      (_name, upperId, lowerId) => {
        const joint = legJoint(CAR_RIG.parts, upperId, lowerId);
        expect(joint.overlapsInPlan).toBe(true);
        expect(joint.gap).toBeLessThanOrEqual(JOINT_GAP_TOLERANCE + 1e-9);
        expect(joint.gap).toBeGreaterThanOrEqual(-joint.maxOverlap);
        expect(joint.ok).toBe(true);
      },
    );

    it("ninguna pieza del robot queda por debajo del suelo (y = 0)", () => {
      const lowest = lowestRobotPoint(CAR_RIG.parts);
      expect(robotAboveGround(CAR_RIG.parts), `${lowest.id} en y = ${lowest.y}`).toBe(true);
    });
  });

  it("refleja las piezas laterales en el plano X = 0", () => {
    const right = CAR_RIG.parts.find((part) => part.id === "doorR");
    const left = CAR_RIG.parts.find((part) => part.id === "doorL");
    expect(right && left).toBeTruthy();
    if (!right || !left) return;
    expect(left.vehicle.position).toEqual([-right.vehicle.position[0], right.vehicle.position[1], right.vehicle.position[2]]);
    expect(left.robot.rotation).toEqual([right.robot.rotation[0], -right.robot.rotation[1], -right.robot.rotation[2]]);
    expect(left.side).toBe(-1);
    expect(right.side).toBe(1);
    expect(left.baseId).toBe("door");
  });

  it("conserva los valores de la referencia en piezas representativas", () => {
    const hood = CAR_RIG.parts.find((part) => part.id === "hood");
    expect(hood?.vehicle).toEqual({ position: [0, 0.86, 1.44], rotation: [0.06, 0, 0], scale: 1 });
    expect(hood?.robot.position).toEqual([0, 3.12, 0.37]);
    expect(hood?.window).toEqual([0.22, 0.62]);
    const head = CAR_RIG.parts.find((part) => part.id === "head");
    expect(head?.vehicle.scale).toBe(0.5);
    expect(head?.robot.scale).toBe(1.15);
    expect(head?.window).toEqual([0.66, 0.9]);
    const wheelFL = CAR_RIG.parts.find((part) => part.id === "wheelFL");
    expect(wheelFL?.vehicle.position).toEqual([-0.86, 0.36, 1.3]);
    expect(wheelFL?.arc).toEqual([-0.6, 0.8, 0]);
  });
});

import { describe, expect, it } from "vitest";

import { BIKE_RIG } from "./bike";
import { CAR_RIG } from "./car";
import { partBounds } from "./contact";
import { JET_FOOT_BASE_ID, JET_HEAD_PART_IDS, JET_LEG_JOINTS, JET_RIG } from "./jet";
import { describeRigContract, robotHeight, robotWidth } from "./rig-contract";
import { TRUCK_RIG } from "./truck";
import type { Rig, RigPart } from "./types";

/** Altura máxima del robot: la del coche y la moto, con el mismo encuadre. */
const MAX_ROBOT_HEIGHT = 4.6;

function part(rig: Rig, id: string): RigPart {
  const found = rig.parts.find((p) => p.id === id);
  if (!found) throw new Error(`No existe la pieza «${id}»`);
  return found;
}

describeRigContract("caza", {
  rig: JET_RIG,
  centerParts: 7,
  sidePairs: 11,
  headPartIds: JET_HEAD_PART_IDS,
  chestPartId: "cockpit",
  legJoints: JET_LEG_JOINTS,
  maxRobotHeight: MAX_ROBOT_HEIGHT,
  lightPartIds: ["wingR", "wingL", "finR", "finL", "intakeR", "intakeL"],
});

describe("caza", () => {
  it("vehículo: morro delante, alas en delta más anchas que el fuselaje, derivas arriba y toberas detrás", () => {
    const bounds = (id: string) => partBounds(part(JET_RIG, id), part(JET_RIG, id).vehicle);
    const maxZ = Math.max(...JET_RIG.parts.map((p) => partBounds(p, p.vehicle).max[2]));
    expect(bounds("nose").max[2]).toBe(maxZ);
    const minZ = Math.min(...JET_RIG.parts.map((p) => partBounds(p, p.vehicle).min[2]));
    expect(bounds("nozzleR").min[2]).toBeCloseTo(minZ, 1);
    expect(bounds("wingR").max[0]).toBeGreaterThan(bounds("midBody").max[0] + 1);
    const maxY = Math.max(...JET_RIG.parts.map((p) => partBounds(p, p.vehicle).max[1]));
    expect(bounds("finR").max[1]).toBe(maxY);
    // Ala en delta: un prisma triangular aplastado.
    expect(part(JET_RIG, "wingR").shapes[0]?.primitive.kind).toBe("prism3");
  });

  it("vehículo: apoyado en su tren de aterrizaje (lo único que toca el suelo)", () => {
    const grounded = JET_RIG.parts.filter((p) => partBounds(p, p.vehicle).min[1] < 0.05).map((p) => p.baseId);
    expect(new Set(grounded)).toEqual(new Set(["noseGear", "mainGear"]));
  });

  it("robot: el más esbelto de los cuatro (tronco y piernas más estrechos) y anguloso (alas, derivas y canards en punta)", () => {
    const core = (rig: Rig, ids: readonly string[]) => robotWidth(rig, new Set(ids));
    const jetLegs = core(JET_RIG, ["intakeR", "intakeL", "nacelleR", "nacelleL"]);
    expect(jetLegs).toBeLessThan(core(CAR_RIG, ["sillRR", "sillRL", "quarterR", "quarterL"]));
    expect(jetLegs).toBeLessThan(core(TRUCK_RIG, ["tankR", "tankL", "mudguardR", "mudguardL"]));
    const chestWidth = (rig: Rig, id: string) => {
      const b = partBounds(part(rig, id));
      return b.max[0] - b.min[0];
    };
    expect(chestWidth(JET_RIG, "cockpit")).toBeLessThan(chestWidth(CAR_RIG, "torso"));
    expect(chestWidth(JET_RIG, "cockpit")).toBeLessThan(chestWidth(BIKE_RIG, "tank") + 0.2);
    for (const id of ["wingR", "finR", "canardR", "lerxR"]) {
      expect(part(JET_RIG, id).shapes.some((s) => s.primitive.kind === "prism3"), id).toBe(true);
    }
    expect(robotHeight(JET_RIG)).toBeGreaterThan(robotHeight(BIKE_RIG) - 0.2);
  });

  it("robot: la cabina es el pecho con la cúpula al frente, las toberas son los pies y las alas van a la espalda", () => {
    expect(part(JET_RIG, "cockpit").robot.rotation[0]).toBeCloseTo(Math.PI / 2, 9);
    const chest = partBounds(part(JET_RIG, "cockpit"));
    const wing = partBounds(part(JET_RIG, "wingR"));
    expect(part(JET_RIG, "wingR").robot.position[2]).toBeLessThan(chest.min[2]);
    expect(wing.max[1]).toBeGreaterThan(chest.max[1]);
    for (const side of ["R", "L"]) {
      expect(partBounds(part(JET_RIG, `${JET_FOOT_BASE_ID}${side}`)).min[1]).toBeLessThan(0.02);
    }
  });

  it("la cabeza sale del lomo: en el caza va oculta dentro del fuselaje central", () => {
    const head = partBounds(part(JET_RIG, "head"), part(JET_RIG, "head").vehicle);
    const body = partBounds(part(JET_RIG, "midBody"), part(JET_RIG, "midBody").vehicle);
    for (let i = 0; i < 3; i += 1) {
      expect(head.min[i] ?? NaN).toBeGreaterThanOrEqual((body.min[i] ?? NaN) - 1e-9);
      expect(head.max[i] ?? NaN).toBeLessThanOrEqual((body.max[i] ?? NaN) + 1e-9);
    }
  });
});

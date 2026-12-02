import { describe, expect, it } from "vitest";

import { BIKE_RIG } from "./bike";
import { CAR_RIG } from "./car";
import { partBounds } from "./contact";
import { JET_RIG } from "./jet";
import { describeRigContract, robotHeight, robotWidth } from "./rig-contract";
import { TRUCK_FOOT_BASE_ID, TRUCK_HEAD_PART_IDS, TRUCK_LEG_JOINTS, TRUCK_RIG } from "./truck";
import type { Rig, RigPart } from "./types";

/** Altura máxima de los robots con el encuadre del coche (la de `bike.test.ts`). */
const BASE_MAX_ROBOT_HEIGHT = 4.6;

function part(rig: Rig, id: string): RigPart {
  const found = rig.parts.find((p) => p.id === id);
  if (!found) throw new Error(`No existe la pieza «${id}»`);
  return found;
}

describeRigContract("camión", {
  rig: TRUCK_RIG,
  centerParts: 7,
  sidePairs: 15,
  headPartIds: TRUCK_HEAD_PART_IDS,
  chestPartId: "cab",
  legJoints: TRUCK_LEG_JOINTS,
  // El encuadre épico del camión se aleja `cameraScale`: cabe un robot así de alto.
  maxRobotHeight: BASE_MAX_ROBOT_HEIGHT * (TRUCK_RIG.cameraScale ?? 1),
  lightPartIds: ["headlightR", "headlightL", "taillightR", "taillightL"],
});

describe("camión", () => {
  it("vehículo: cabina delante con faros y parrilla, caja detrás, ruedas dobles traseras y depósitos y escapes a los lados", () => {
    const cabPart = part(TRUCK_RIG, "cab");
    const cab = partBounds(cabPart, cabPart.vehicle);
    const boxRear = partBounds(part(TRUCK_RIG, "boxRear"), part(TRUCK_RIG, "boxRear").vehicle);
    expect(cab.min[2]).toBeGreaterThan(boxRear.max[2]);
    // Faros y parrilla en la cara delantera de la cabina (la de su caja principal).
    const shell = cabPart.shapes[0]?.primitive;
    const cabFront = cabPart.vehicle.position[2] + (shell?.kind === "box" ? shell.depth / 2 : NaN);
    for (const id of ["headlightR", "grilleR"]) {
      const p = part(TRUCK_RIG, id);
      expect(partBounds(p, p.vehicle).min[2], id).toBeGreaterThanOrEqual(cabFront - 0.05);
    }
    // Ruedas dobles: dos neumáticos por pieza trasera, uno en las delanteras.
    const tires = (id: string) => part(TRUCK_RIG, id).shapes.filter((s) => s.slot === "tire" && s.primitive.kind === "cylinder");
    expect(tires("wheelRR")).toHaveLength(2);
    expect(tires("wheelFR")).toHaveLength(1);
    // Escapes verticales detrás de la cabina, más altos que ella.
    const exhaust = part(TRUCK_RIG, "exhaustR");
    expect(partBounds(exhaust, exhaust.vehicle).max[1]).toBeGreaterThan(cab.max[1]);
    expect(exhaust.vehicle.rotation).toEqual([0, 0, 0]);
    expect(part(TRUCK_RIG, "tankR").vehicle.position[0]).toBeGreaterThan(0.5);
  });

  it("robot: el más alto y el más ancho de los cuatro, y el camión el vehículo más alto", () => {
    for (const other of [CAR_RIG, BIKE_RIG, JET_RIG]) {
      expect(robotHeight(TRUCK_RIG), other.id).toBeGreaterThan(robotHeight(other));
      expect(robotWidth(TRUCK_RIG), other.id).toBeGreaterThan(robotWidth(other));
    }
    // Piernas gruesas: la espinilla del camión es más ancha que cualquier pieza de pierna de los demás robots.
    const shinWidth = (rig: Rig, id: string) => {
      const b = partBounds(part(rig, id));
      return b.max[0] - b.min[0];
    };
    expect(shinWidth(TRUCK_RIG, "mudguardR")).toBeGreaterThan(shinWidth(CAR_RIG, "quarterR"));
    expect(shinWidth(TRUCK_RIG, "mudguardR")).toBeGreaterThan(shinWidth(BIKE_RIG, "forkR"));
  });

  it("robot: la cabina es el pecho volcada hacia delante, las ruedas delanteras van a los hombros y los pies en el suelo", () => {
    const cab = part(TRUCK_RIG, "cab");
    expect(cab.robot.rotation[0]).toBeCloseTo(Math.PI / 2, 9);
    const wheel = partBounds(part(TRUCK_RIG, "wheelFR"));
    const chest = partBounds(cab);
    expect(wheel.min[1]).toBeGreaterThan(chest.min[1]);
    expect(wheel.min[0]).toBeGreaterThan(chest.max[0]);
    for (const side of ["R", "L"]) {
      expect(partBounds(part(TRUCK_RIG, `${TRUCK_FOOT_BASE_ID}${side}`)).min[1]).toBeLessThan(0.02);
    }
  });

  it("su encuadre épico se aleja lo que crece el robot respecto al coche", () => {
    const scale = TRUCK_RIG.cameraScale ?? 1;
    expect(scale).toBeGreaterThan(1);
    expect(robotHeight(TRUCK_RIG) / scale).toBeLessThan(BASE_MAX_ROBOT_HEIGHT);
  });
});

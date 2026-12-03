import { Box3, BoxGeometry, CylinderGeometry, Euler, Group, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { box, centerPart, cylinder, prism3, pyramid } from "./builders";
import {
  boundsGap,
  legJoint,
  lowestRobotPoint,
  partBounds,
  robotAboveGround,
  rotateXYZ,
  verticalJoint,
} from "./contact";

const EPSILON = 1e-9;

describe("contacto entre piezas", () => {
  it("rotateXYZ gira igual que una Euler XYZ de three.js", () => {
    const rotations: [number, number, number][] = [
      [0.3, -1.1, 0.7],
      [Math.PI / 2, 0.05, 0],
      [-0.4, 2.2, -1.3],
    ];
    for (const rotation of rotations) {
      const v = new Vector3(0.3, -0.8, 1.2);
      const expected = v.clone().applyEuler(new Euler(...rotation, "XYZ"));
      const actual = rotateXYZ([v.x, v.y, v.z], rotation);
      expect(Math.abs(actual[0] - expected.x)).toBeLessThan(EPSILON);
      expect(Math.abs(actual[1] - expected.y)).toBeLessThan(EPSILON);
      expect(Math.abs(actual[2] - expected.z)).toBeLessThan(EPSILON);
    }
  });

  it("la caja de una pieza coincide con la de three.js para las mismas mallas, desplazamientos, giros y escala", () => {
    const part = centerPart({
      id: "prueba",
      slot: "primary",
      shapes: [
        box(0.4, 0.2, 0.6, { offset: [0.1, 0.2, -0.3], rotation: [0.2, 0.4, -0.3] }),
        cylinder(0.15, 0.5, { offset: [-0.2, 0, 0.1], rotation: [0, 0, Math.PI / 2], scale: [1.2, 0.8, 1.2] }),
      ],
      vehicle: { position: [0, 0, 0] },
      robot: { position: [0.5, 2, -0.4], rotation: [0.7, -0.2, 0.3], scale: 1.3 },
      window: [0, 1],
    });
    // Misma pieza con three.js: grupo con la pose y una malla por primitiva (caja envolvente de las 8 esquinas).
    const group = new Group();
    group.position.set(...part.robot.position);
    group.rotation.set(...part.robot.rotation);
    group.scale.setScalar(part.robot.scale);
    const meshes = [
      new Mesh(new BoxGeometry(0.4, 0.2, 0.6)),
      // Cilindro de 4 lados girado: sus esquinas son las de la caja de la primitiva.
      new Mesh(new BoxGeometry(0.3, 0.5, 0.3)),
    ];
    meshes[0]?.position.set(0.1, 0.2, -0.3);
    meshes[0]?.rotation.set(0.2, 0.4, -0.3);
    meshes[1]?.position.set(-0.2, 0, 0.1);
    meshes[1]?.rotation.set(0, 0, Math.PI / 2);
    meshes[1]?.scale.set(1.2, 0.8, 1.2);
    for (const mesh of meshes) group.add(mesh);
    group.updateMatrixWorld(true);
    const expected = new Box3().setFromObject(group, true);
    const actual = partBounds(part);
    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs((actual.min[i] ?? NaN) - expected.min.getComponent(i))).toBeLessThan(1e-6);
      expect(Math.abs((actual.max[i] ?? NaN) - expected.max.getComponent(i))).toBeLessThan(1e-6);
    }
  });

  it("la caja de un prisma triangular y de una pirámide es la de sus vértices, como la de three.js", () => {
    const part = centerPart({
      id: "ala",
      slot: "primary",
      shapes: [
        prism3(1, 0.06, { offset: [0.3, 0.1, -0.2], rotation: [0.2, 1.77, -0.1], scale: [1.7, 1, 1.4] }),
        pyramid(0.13, 0.3, { offset: [0.6, 0.1, 0.35], rotation: [0, 0, -Math.PI / 2] }),
      ],
      vehicle: { position: [0, 0, 0] },
      robot: { position: [0.6, 3.8, -0.7], rotation: [1.87, 0.8, -0.35], scale: 0.72 },
      window: [0, 1],
    });
    const group = new Group();
    group.position.set(...part.robot.position);
    group.rotation.set(...part.robot.rotation);
    group.scale.setScalar(part.robot.scale);
    const shapes = [new CylinderGeometry(1, 1, 0.06, 3, 1), new CylinderGeometry(0, 0.13, 0.3, 4, 1)];
    const meshes = shapes.map((geometry) => new Mesh(geometry));
    meshes[0]?.position.set(0.3, 0.1, -0.2);
    meshes[0]?.rotation.set(0.2, 1.77, -0.1);
    meshes[0]?.scale.set(1.7, 1, 1.4);
    meshes[1]?.position.set(0.6, 0.1, 0.35);
    meshes[1]?.rotation.set(0, 0, -Math.PI / 2);
    for (const mesh of meshes) group.add(mesh);
    group.updateMatrixWorld(true);
    const expected = new Box3().setFromObject(group, true);
    const actual = partBounds(part);
    for (let i = 0; i < 3; i += 1) {
      expect(Math.abs((actual.min[i] ?? NaN) - expected.min.getComponent(i))).toBeLessThan(1e-6);
      expect(Math.abs((actual.max[i] ?? NaN) - expected.max.getComponent(i))).toBeLessThan(1e-6);
    }
  });

  it("legJoint: exige que se crucen en planta, hueco ≤ 0,02 y solape ≤ la mitad del alto de la pieza de abajo", () => {
    const block = (id: string, y: number, height: number, x = 0) =>
      centerPart({ id, slot: "primary", shapes: [box(0.4, height, 0.4)], vehicle: { position: [0, 0, 0] }, robot: { position: [x, y, 0] }, window: [0, 1] });
    const foot = block("pie", 0.1, 0.2);
    const touching = block("espinilla", 0.7, 1.0);
    const floating = block("flotante", 0.73, 1.0);
    const sunk = block("hundida", 0.59, 1.0);
    const beside = block("al lado", 0.7, 1.0, 1);
    const parts = [foot, touching, floating, sunk, beside];
    expect(legJoint(parts, "espinilla", "pie")).toMatchObject({ ok: true, lowerHeight: 0.2, maxOverlap: 0.1 });
    expect(legJoint(parts, "flotante", "pie").ok).toBe(false);
    // Se mete 0,11 en un pie de 0,2: más de la mitad, lo atraviesa.
    expect(legJoint(parts, "hundida", "pie").ok).toBe(false);
    expect(legJoint(parts, "al lado", "pie").ok).toBe(false);
    expect(lowestRobotPoint(parts)).toEqual({ id: "pie", y: 0 });
    expect(robotAboveGround(parts)).toBe(true);
    expect(robotAboveGround([...parts, block("bajo el suelo", 0.05, 0.2)])).toBe(false);
  });

  it("separación entre cajas y articulación vertical", () => {
    const upper = { min: [0, 1.1, 0], max: [1, 2, 1] } as const;
    const lower = { min: [0.5, 0, 0.5], max: [1.5, 1, 1.5] } as const;
    expect(boundsGap(upper, lower)).toBeCloseTo(0.1, 12);
    expect(verticalJoint(upper, lower)).toEqual({ gap: upper.min[1] - lower.max[1], overlapsInPlan: true });
    const apart = { min: [3, 0, 0], max: [4, 1, 1] } as const;
    expect(verticalJoint(upper, apart).overlapsInPlan).toBe(false);
    expect(boundsGap(upper, upper)).toBe(0);
  });
});

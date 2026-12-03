import { describe, expect, it } from "vitest";

import { lengthVec3, subVec3 } from "@/lib/math";

import { createEpicCameraPath, type OrbitPose } from "@/lib/rhythm/epic";

import {
  aroundTarget,
  clampToOrbit,
  FRAMING,
  ORBIT_LIMITS,
  fieldOfView,
  fitLens,
  framingFactor,
  framingStep,
  initialCamera,
  lensCameraPoses,
  LENS_AZIMUTH_STEPS,
  mixLens,
  NEUTRAL_LENS,
  unionExtents,
  type Lens,
  type NdcExtents,
  type SafeArea,
} from "./framing";

/** Fracción del alto desde arriba (0 borde superior) de una y en NDC con la lente aplicada. */
function screenY(y: number, lens: Lens): number {
  return (1 - (lens.zoom * y + 2 * lens.shift)) / 2;
}

/** Fracción del ancho desde la izquierda de una x en NDC con la lente aplicada. */
function screenX(x: number, lens: Lens): number {
  return (lens.zoom * x + 1) / 2;
}

function expectInside(extents: NdcExtents, lens: Lens, safe: SafeArea): void {
  const eps = 1e-9;
  expect(screenY(extents.maxY, lens)).toBeGreaterThanOrEqual(safe.top - eps);
  expect(screenY(extents.minY, lens)).toBeLessThanOrEqual(safe.bottom + eps);
  expect(screenX(extents.minX, lens)).toBeGreaterThanOrEqual(safe.side - eps);
  expect(screenX(extents.maxX, lens)).toBeLessThanOrEqual(1 - safe.side + eps);
}

describe("lente para pantallas compactas", () => {
  // Pixel 7 en vertical: telemetría hasta el 14 % y barra desde el 82 %.
  const phone: SafeArea = { top: 0.14, bottom: 0.82, side: 0.025 };

  it("un camión más ancho que el lienzo se aleja hasta caber a lo ancho, con margen", () => {
    const truck: NdcExtents = { minX: -1.5, maxX: 1.4, minY: -0.4, maxY: 0.3 };
    const lens = fitLens(truck, phone);
    expect(lens.zoom).toBeCloseTo((1 - 2 * phone.side) / 1.5, 12);
    expectInside(truck, lens, phone);
  });

  it("un robot más alto que la zona visible se aleja hasta caber a lo alto y queda centrado en ella", () => {
    const robot: NdcExtents = { minX: -0.4, maxX: 0.4, minY: -0.9, maxY: 0.8 };
    const lens = fitLens(robot, phone);
    expect(lens.zoom).toBeLessThan(1);
    expectInside(robot, lens, phone);
    const center = (screenY(robot.maxY, lens) + screenY(robot.minY, lens)) / 2;
    expect(center).toBeCloseTo((phone.top + phone.bottom) / 2, 12);
    // Llena la zona a lo alto: el factor limitante es la altura.
    expect(screenY(robot.maxY, lens)).toBeCloseTo(phone.top, 12);
    expect(screenY(robot.minY, lens)).toBeCloseTo(phone.bottom, 12);
  });

  it("un rig que ya cabe no se agranda (zoom 1), pero sube al centro de la zona visible", () => {
    const car: NdcExtents = { minX: -0.5, maxX: 0.5, minY: -0.3, maxY: 0.2 };
    const lens = fitLens(car, phone);
    expect(lens.zoom).toBe(1);
    expect(lens.shift).toBeGreaterThan(0);
    expectInside(car, lens, phone);
  });

  it("con la zona de todo el lienzo y un rig centrado que cabe, la lente es neutra", () => {
    const lens = fitLens({ minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 }, { top: 0, bottom: 1, side: 0 });
    expect(lens.zoom).toBe(1);
    expect(lens.shift).toBeCloseTo(0, 12);
  });

  it("con datos no válidos devuelve la lente neutra", () => {
    const ok: NdcExtents = { minX: -1, maxX: 1, minY: -1, maxY: 1 };
    expect(fitLens({ ...ok, maxY: -1 }, phone)).toEqual(NEUTRAL_LENS);
    expect(fitLens({ ...ok, minX: Number.NaN }, phone)).toEqual(NEUTRAL_LENS);
    expect(fitLens(ok, { top: 0.8, bottom: 0.2, side: 0 })).toEqual(NEUTRAL_LENS);
    expect(fitLens(ok, { ...phone, top: Number.POSITIVE_INFINITY })).toEqual(NEUTRAL_LENS);
  });

  it("mezcla las lentes de vehículo y robot de forma lineal", () => {
    const a: Lens = { zoom: 0.6, shift: 0.1 };
    const b: Lens = { zoom: 0.9, shift: -0.05 };
    expect(mixLens(a, b, 0)).toEqual(a);
    expect(mixLens(a, b, 1)).toEqual(b);
    const half = mixLens(a, b, 0.5);
    expect(half.zoom).toBeCloseTo(0.75, 12);
    expect(half.shift).toBeCloseTo(0.025, 12);
  });

  it("une extremos y no inventa ninguno sin datos", () => {
    expect(unionExtents([])).toBeNull();
    expect(
      unionExtents([
        { minX: -1, maxX: 0.2, minY: -0.1, maxY: 0.4 },
        { minX: -0.3, maxX: 0.9, minY: -0.6, maxY: 0.1 },
      ]),
    ).toEqual({ minX: -1, maxX: 0.9, minY: -0.6, maxY: 0.4 });
  });

  it("gira la cámara alrededor de su punto de mira sin cambiar distancia ni altura", () => {
    const start = initialCamera();
    const poses = aroundTarget(start);
    expect(poses).toHaveLength(LENS_AZIMUTH_STEPS);
    expect(poses[0]?.position[0]).toBeCloseTo(start.position[0], 12);
    const d0 = lengthVec3(subVec3(start.position, start.target));
    for (const pose of poses) {
      expect(pose.target).toEqual(start.target);
      expect(lengthVec3(subVec3(pose.position, pose.target))).toBeCloseTo(d0, 12);
      expect(pose.position[1]).toBeCloseTo(start.position[1], 12);
    }
    const azimuths = new Set(poses.map((p) => Math.atan2(p.position[0], p.position[2]).toFixed(6)));
    expect(azimuths.size).toBe(LENS_AZIMUTH_STEPS);
  });

  it("lleva una cámara a los límites de la órbita como OrbitControls: el contrapicado épico sube al ángulo polar máximo", () => {
    const epicEnd = createEpicCameraPath(initialCamera(), undefined, 1)(1);
    const polar = (pose: OrbitPose) => {
      const off = subVec3(pose.position, pose.target);
      return Math.acos(off[1] / lengthVec3(off));
    };
    expect(polar(epicEnd)).toBeGreaterThan(ORBIT_LIMITS.maxPolarAngle);
    const rest = clampToOrbit(epicEnd);
    expect(polar(rest)).toBeCloseTo(ORBIT_LIMITS.maxPolarAngle, 12);
    expect(lengthVec3(subVec3(rest.position, rest.target))).toBeCloseTo(lengthVec3(subVec3(epicEnd.position, epicEnd.target)), 12);
    expect(Math.atan2(rest.position[0], rest.position[2])).toBeCloseTo(Math.atan2(epicEnd.position[0], epicEnd.position[2]), 12);
    // Una cámara dentro de los límites no cambia.
    const initial = initialCamera();
    clampToOrbit(initial).position.forEach((v, i) => expect(v).toBeCloseTo(initial.position[i] ?? NaN, 12));
  });

  it("mide el vehículo desde la cámara inicial y la de después de volver, y el robot desde el plano épico y el reducido", () => {
    const epicEnd = createEpicCameraPath(initialCamera(), undefined, 1.1)(1);
    const { vehicle, robot } = lensCameraPoses(epicEnd);
    expect(vehicle).toHaveLength(2 * LENS_AZIMUTH_STEPS);
    expect(robot).toHaveLength(2 * LENS_AZIMUTH_STEPS);
    const distances = (list: typeof vehicle) =>
      [...new Set(list.map((p) => lengthVec3(subVec3(p.position, p.target)).toFixed(6)))].sort();
    // Vehículo: 11,5 (inicial) y la distancia épica final menos la diferencia del encuadre (más cerca).
    const back = lengthVec3(subVec3(epicEnd.position, epicEnd.target)) - (FRAMING.distanceRobot - FRAMING.distanceVehicle);
    expect(distances(vehicle)).toEqual([back.toFixed(6), FRAMING.distanceVehicle.toFixed(6)].sort());
    // Robot: el plano épico final y el encuadre de robot sin trayectoria (13,5).
    expect(distances(robot)).toEqual(
      [lengthVec3(subVec3(epicEnd.position, epicEnd.target)).toFixed(6), FRAMING.distanceRobot.toFixed(6)].sort(),
    );
  });
});

describe("encuadre normal", () => {
  it("la cámara inicial está a la distancia de vehículo mirando a la altura de vehículo", () => {
    const camera = initialCamera();
    expect(camera.target).toEqual([0, FRAMING.targetYVehicle, 0]);
    expect(lengthVec3(subVec3(camera.position, camera.target))).toBeCloseTo(FRAMING.distanceVehicle, 12);
  });

  it("el factor va de 0 (vehículo) a 1 (robot)", () => {
    expect(framingFactor(0)).toBe(0);
    expect(framingFactor(1)).toBe(1);
  });

  it("aplicar el encuadre completo lleva a la distancia y altura de robot, y deshacerlo vuelve", () => {
    const start = initialCamera();
    const robot = framingStep(start, 1, false);
    expect(lengthVec3(subVec3(robot.position, robot.target))).toBeCloseTo(FRAMING.distanceRobot, 12);
    expect(robot.target[1]).toBeCloseTo(FRAMING.targetYRobot, 12);
    const back = framingStep(robot, -1, false);
    back.position.forEach((v, i) => expect(v).toBeCloseTo(start.position[i] ?? NaN, 9));
  });

  it("con movimiento reducido no gira la cámara", () => {
    const start = initialCamera();
    const step = framingStep(start, 1, true);
    const az0 = Math.atan2(start.position[0], start.position[2]);
    const az1 = Math.atan2(step.position[0], step.position[2]);
    expect(az1).toBeCloseTo(az0, 12);
  });

  it("el giro del encuadre es el del acabado (por defecto, el del núcleo común)", () => {
    const start = initialCamera();
    const azimuth = (pose: { position: readonly number[] }) => Math.atan2(pose.position[0] ?? 0, pose.position[2] ?? 0);
    const az0 = azimuth(start);
    expect(azimuth(framingStep(start, 1, false)) - az0).toBeCloseTo(FRAMING.sweep, 12);
    expect(azimuth(framingStep(start, 1, false, 0.5)) - az0).toBeCloseTo(0.5, 12);
    expect(azimuth(framingStep(start, 1, true, 0.5)) - az0).toBeCloseTo(0, 12);
  });

  it("abre el campo de visión en pantallas verticales", () => {
    expect(fieldOfView(30, 16 / 9)).toBe(30);
    expect(fieldOfView(30, 412 / 915)).toBeCloseTo(43.5, 12);
  });
});

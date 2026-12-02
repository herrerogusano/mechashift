import { describe, expect, it } from "vitest";

import { lengthVec3, subVec3 } from "@/lib/math";

import { FRAMING, fieldOfView, framingFactor, framingStep, initialCamera } from "./framing";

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

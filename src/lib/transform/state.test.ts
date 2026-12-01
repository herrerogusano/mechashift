import { describe, expect, it } from "vitest";

import { restingState, toggleTarget, TRANSFORM_STATES } from "./state";

describe("estado de la transformación", () => {
  it("tiene exactamente los cuatro valores que usan las pruebas E2E", () => {
    expect(TRANSFORM_STATES).toEqual(["vehicle", "transforming", "robot", "reverting"]);
  });

  it("el botón transforma desde vehículo o mientras vuelve, y vuelve desde robot o mientras transforma", () => {
    expect(toggleTarget("vehicle")).toBe(1);
    expect(toggleTarget("reverting")).toBe(1);
    expect(toggleTarget("robot")).toBe(0);
    expect(toggleTarget("transforming")).toBe(0);
  });

  it("un progreso fijado solo es robot cuando llega a 1", () => {
    expect(restingState(0)).toBe("vehicle");
    expect(restingState(0.99)).toBe("vehicle");
    expect(restingState(1)).toBe("robot");
  });
});

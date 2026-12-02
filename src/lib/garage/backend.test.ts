import { describe, expect, it } from "vitest";

import { classifyGarageError, GARAGE_COLUMNS, GARAGE_FAILURE_MESSAGES } from "./backend";
import { GARAGE_MESSAGES } from "./schema";

describe("clasificación de errores del hangar", () => {
  it.each([
    [{ code: "MS020", message: "garage_limit_reached" }, "limit"],
    [{ code: "P0001", message: "garage_limit_reached" }, "limit"],
    [{ code: "42501", message: "permission denied for table garage_vehicles" }, "session"],
    [{ code: "PGRST301", message: "JWT expired" }, "session"],
    [{ code: "", message: "TypeError: Failed to fetch" }, "network"],
    [{ code: "", message: "TypeError: Load failed" }, "network"],
    [{ code: "23514", message: "violates check constraint" }, "unknown"],
    [null, "unknown"],
  ])("%j → %s", (error, failure) => {
    expect(classifyGarageError(error)).toBe(failure);
  });

  it("el mensaje del límite es el del esquema y todos están en español", () => {
    expect(GARAGE_FAILURE_MESSAGES.limit).toBe(GARAGE_MESSAGES.limit);
    for (const message of Object.values(GARAGE_FAILURE_MESSAGES)) expect(message).toMatch(/hangar|sesión|conectar/);
  });

  it("las columnas leídas son las de la tabla", () => {
    expect(GARAGE_COLUMNS.split(",")).toEqual([
      "id",
      "user_id",
      "name",
      "vehicle",
      "finish",
      "color_body",
      "color_detail",
      "color_accent",
      "color_lights",
      "transform_count",
      "created_at",
      "updated_at",
    ]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { FINISH_IDS } from "@/lib/finishes/types";
import { VEHICLE_IDS } from "@/lib/vehicles";

import {
  colorErrorMessage,
  GARAGE_COLOR_PATTERN,
  GARAGE_LIMIT,
  GARAGE_LIMIT_ERROR_CODE,
  GARAGE_LIMIT_ERROR_MESSAGE,
  GARAGE_MESSAGES,
  GARAGE_NAME_MAX_LENGTH,
  isGarageLimitError,
  isValidGarageName,
  nameError,
  nameLength,
  parseGarageRow,
  toInsertRow,
  validateGarageVehicle,
  type GarageVehicleInput,
  type GarageVehicleRow,
} from "./schema";

const VALID: GarageVehicleInput = {
  name: "Furgón Ñandú",
  vehicle: "car",
  finish: "metalico-pulido",
  colors: { body: "#E4573D", details: "#1f2a44", accent: "#FFD166", lights: "#7af0ff" },
};

function withInput(patch: Partial<GarageVehicleInput>): GarageVehicleInput {
  return { ...VALID, ...patch };
}

function withColor(zone: keyof GarageVehicleInput["colors"], value: string): GarageVehicleInput {
  return { ...VALID, colors: { ...VALID.colors, [zone]: value } };
}

describe("nombre del vehículo del hangar", () => {
  it.each([
    ["a", "a", "un carácter"],
    ["Furgón Ñandú", "Furgón Ñandú", "acentos y eñe"],
    ["   Rayo de Cádiz   ", "Rayo de Cádiz", "espacios recortados"],
    ["\tPingüino\n", "Pingüino", "tabulador y salto de línea recortados"],
    ["é".repeat(40), "é".repeat(40), "40 caracteres con acentos"],
    [`  ${"x".repeat(40)}  `, "x".repeat(40), "40 caracteres tras recortar"],
    ["Cohete 🚀", "Cohete 🚀", "emoji (1 carácter, como en Postgres)"],
    ["Camión  doble", "Camión  doble", "espacios internos conservados"],
  ])("acepta %j (%s)", (input, expected) => {
    expect(nameError(input)).toBeNull();
    const result = validateGarageVehicle(withInput({ name: input }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe(expected);
  });

  it("normaliza a NFC: una e con tilde combinada cuenta como un carácter", () => {
    const decomposed = "é".repeat(40);
    expect(decomposed.length).toBe(80);
    const result = validateGarageVehicle(withInput({ name: decomposed }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.name).toBe("é".repeat(40));
  });

  it("cuenta 40 emojis como 40 caracteres aunque ocupen 80 unidades UTF-16", () => {
    const name = "🚀".repeat(40);
    expect(name.length).toBe(80);
    expect(nameLength(name)).toBe(40);
    expect(nameError(name)).toBeNull();
    expect(nameError("🚀".repeat(41))).toBe(GARAGE_MESSAGES.nameTooLong);
  });

  it.each<[string, string, string]>([
    ["", GARAGE_MESSAGES.nameEmpty, "vacío"],
    ["    ", GARAGE_MESSAGES.nameEmpty, "solo espacios"],
    ["\t\n", GARAGE_MESSAGES.nameEmpty, "solo espacios en blanco"],
    ["á".repeat(41), GARAGE_MESSAGES.nameTooLong, "41 caracteres con acentos"],
    ["x".repeat(41), GARAGE_MESSAGES.nameTooLong, "41 caracteres"],
    [`  ${"x".repeat(41)}  `, GARAGE_MESSAGES.nameTooLong, "41 caracteres tras recortar"],
  ])("rechaza %j (%s)", (input, message) => {
    expect(nameError(input)).toBe(message);
    const result = validateGarageVehicle(withInput({ name: input }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.name).toBe(message);
  });

  it("la regla de la tabla exige el nombre ya recortado", () => {
    expect(isValidGarageName("Rayo")).toBe(true);
    expect(isValidGarageName(" Rayo")).toBe(false);
    expect(isValidGarageName("Rayo ")).toBe(false);
    expect(isValidGarageName("")).toBe(false);
    expect(isValidGarageName("x".repeat(GARAGE_NAME_MAX_LENGTH))).toBe(true);
    expect(isValidGarageName("x".repeat(GARAGE_NAME_MAX_LENGTH + 1))).toBe(false);
  });
});

describe("vehículo y acabado del hangar", () => {
  it.each(VEHICLE_IDS)("acepta el vehículo %s", (vehicle) => {
    expect(validateGarageVehicle(withInput({ vehicle })).ok).toBe(true);
  });

  it.each(FINISH_IDS)("acepta el acabado %s", (finish) => {
    expect(validateGarageVehicle(withInput({ finish })).ok).toBe(true);
  });

  it.each(["", "boat", "Car", "CAR", " car", "coche", "tank"])("rechaza el vehículo %j", (vehicle) => {
    const result = validateGarageVehicle(withInput({ vehicle }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toEqual({ vehicle: GARAGE_MESSAGES.vehicle });
  });

  it.each(["", "mate", "Neon", "NEON", "neón", "low poly plano", "metalico_pulido"])("rechaza el acabado %j", (finish) => {
    const result = validateGarageVehicle(withInput({ finish }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toEqual({ finish: GARAGE_MESSAGES.finish });
  });
});

describe("colores del hangar", () => {
  it.each([
    ["#E4573D", "#E4573D"],
    ["#e4573d", "#E4573D"],
    ["#aBcDeF", "#ABCDEF"],
    ["e4573d", "#E4573D"],
    ["  #7af0ff ", "#7AF0FF"],
    ["#000000", "#000000"],
    ["#FFFFFF", "#FFFFFF"],
  ])("acepta %j en cada zona y lo guarda como %s", (input, expected) => {
    for (const zone of ["body", "details", "accent", "lights"] as const) {
      const result = validateGarageVehicle(withColor(zone, input));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.colors[zone]).toBe(expected);
        expect(GARAGE_COLOR_PATTERN.test(result.value.colors[zone])).toBe(true);
      }
    }
  });

  it.each([
    ["", "vacío"],
    ["#", "solo almohadilla"],
    ["#FFF", "3 dígitos"],
    ["#E4573", "5 dígitos"],
    ["#E4573D0", "7 dígitos"],
    ["#E4573DFF", "8 dígitos"],
    ["#GGGGGG", "no hexadecimal"],
    ["##E4573D", "doble almohadilla"],
    ["rgb(1,2,3)", "rgb"],
    ["red", "nombre de color"],
  ])("rechaza %j (%s) con el mensaje de su zona", (input) => {
    for (const zone of ["body", "details", "accent", "lights"] as const) {
      const result = validateGarageVehicle(withColor(zone, input));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors).toEqual({ [zone]: colorErrorMessage(zone) });
    }
  });

  it("la regla de la tabla exige la almohadilla y 6 dígitos exactos", () => {
    expect(GARAGE_COLOR_PATTERN.test("#e4573d")).toBe(true);
    expect(GARAGE_COLOR_PATTERN.test("#E4573D")).toBe(true);
    expect(GARAGE_COLOR_PATTERN.test("E4573D")).toBe(false);
    expect(GARAGE_COLOR_PATTERN.test("#E4573D\n")).toBe(false);
    expect(GARAGE_COLOR_PATTERN.test(" #E4573D")).toBe(false);
  });

  it("los mensajes nombran la zona en español", () => {
    expect(colorErrorMessage("body")).toContain("carrocería");
    expect(colorErrorMessage("lights")).toContain("luces");
  });
});

describe("validación completa", () => {
  it("acumula los errores de todos los campos", () => {
    const result = validateGarageVehicle({
      name: " ",
      vehicle: "boat",
      finish: "mate",
      colors: { body: "#12345", details: "zzz", accent: "", lights: "#ABCDEFF" },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["accent", "body", "details", "finish", "lights", "name", "vehicle"].sort(),
      );
    }
  });

  it("devuelve el borrador normalizado y su fila de inserción", () => {
    const result = validateGarageVehicle(withInput({ name: "  Furgón Ñandú  " }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      name: "Furgón Ñandú",
      vehicle: "car",
      finish: "metalico-pulido",
      colors: { body: "#E4573D", details: "#1F2A44", accent: "#FFD166", lights: "#7AF0FF" },
    });
    expect(toInsertRow(result.value)).toEqual({
      name: "Furgón Ñandú",
      vehicle: "car",
      finish: "metalico-pulido",
      color_body: "#E4573D",
      color_detail: "#1F2A44",
      color_accent: "#FFD166",
      color_lights: "#7AF0FF",
    });
  });
});

describe("filas de la base de datos", () => {
  const ROW: GarageVehicleRow = {
    id: "0b6f2a52-8f43-4c1e-9d1e-1f6a1d3c7e10",
    user_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    name: "Pájaro de acero",
    vehicle: "jet",
    finish: "infernal",
    color_body: "#e4573d",
    color_detail: "#1F2A44",
    color_accent: "#ffd166",
    color_lights: "#7AF0FF",
    transform_count: 3,
    created_at: "2026-12-02T08:24:57.123+00:00",
    updated_at: "2026-12-02T09:00:00+00:00",
  };

  it("convierte una fila válida al modelo de la aplicación con colores en mayúsculas", () => {
    expect(parseGarageRow(ROW)).toEqual({
      id: ROW.id,
      name: "Pájaro de acero",
      vehicle: "jet",
      finish: "infernal",
      colors: { body: "#E4573D", details: "#1F2A44", accent: "#FFD166", lights: "#7AF0FF" },
      transformCount: 3,
      createdAt: ROW.created_at,
      updatedAt: ROW.updated_at,
    });
  });

  it.each([
    ["nombre vacío", { name: "" }],
    ["nombre sin recortar", { name: " Pájaro" }],
    ["nombre de 41", { name: "x".repeat(41) }],
    ["vehículo desconocido", { vehicle: "boat" }],
    ["acabado desconocido", { finish: "mate" }],
    ["color sin almohadilla", { color_body: "E4573D" }],
    ["color corto", { color_lights: "#FFF" }],
    ["contador negativo", { transform_count: -1 }],
    ["contador decimal", { transform_count: 1.5 }],
    ["contador como texto", { transform_count: "3" }],
    ["sin id", { id: undefined }],
  ])("descarta una fila con %s", (_label, patch) => {
    expect(parseGarageRow({ ...ROW, ...patch })).toBeNull();
  });

  it.each([null, undefined, 42, "fila", []])("descarta %j", (value) => {
    expect(parseGarageRow(value)).toBeNull();
  });
});

describe("error del límite de 20", () => {
  it("reconoce el error del trigger por código o por mensaje", () => {
    expect(isGarageLimitError({ code: GARAGE_LIMIT_ERROR_CODE, message: GARAGE_LIMIT_ERROR_MESSAGE })).toBe(true);
    expect(isGarageLimitError({ code: "MS020", message: "otro" })).toBe(true);
    expect(isGarageLimitError({ code: "P0001", message: "garage_limit_reached" })).toBe(true);
  });

  it.each([null, undefined, "garage_limit_reached", { code: "42501", message: "permission denied" }, {}])(
    "no confunde %j con el límite",
    (error) => {
      expect(isGarageLimitError(error)).toBe(false);
    },
  );

  it("el mensaje para el usuario menciona el límite", () => {
    expect(GARAGE_MESSAGES.limit).toContain(`${GARAGE_LIMIT} de ${GARAGE_LIMIT}`);
  });
});

describe("coherencia con la migración", () => {
  const migrationsDir = fileURLToPath(new URL("../../../supabase/migrations/", import.meta.url));
  const files = readdirSync(migrationsDir).filter((file) => /^\d{14}_garage_vehicles\.sql$/.test(file));
  const sql = files.length === 1 ? readFileSync(`${migrationsDir}${files[0]}`, "utf8") : "";

  function sqlList(values: readonly string[]): string {
    return values.map((value) => `'${value}'`).join(", ");
  }

  it("existe una única migración del hangar con nombre de la CLI de Supabase", () => {
    expect(files).toHaveLength(1);
  });

  it("los vehículos permitidos coinciden", () => {
    expect(sql).toContain(`check (vehicle in (${sqlList(VEHICLE_IDS)}))`);
  });

  it("los acabados permitidos coinciden", () => {
    expect(sql).toContain(`check (finish in (${sqlList(FINISH_IDS)}))`);
  });

  it("la regla del nombre coincide", () => {
    expect(sql).toContain(`check (name = btrim(name) and char_length(name) between 1 and ${GARAGE_NAME_MAX_LENGTH})`);
  });

  it("la regla de los cuatro colores coincide", () => {
    for (const column of ["color_body", "color_detail", "color_accent", "color_lights"]) {
      expect(sql).toContain(`check (${column} ~ '${GARAGE_COLOR_PATTERN.source}')`);
    }
  });

  it("el límite, el código y el mensaje del trigger coinciden", () => {
    expect(sql).toContain(`if vehicle_count >= ${GARAGE_LIMIT} then`);
    expect(sql).toContain(`errcode = '${GARAGE_LIMIT_ERROR_CODE}'`);
    expect(sql).toContain(`message = '${GARAGE_LIMIT_ERROR_MESSAGE}'`);
  });
});

/**
 * Esquema del hangar: validación en el cliente con las mismas reglas que la
 * migración `supabase/migrations/*_garage_vehicles.sql` y conversión entre las
 * filas de `public.garage_vehicles` y el modelo de la aplicación.
 *
 * Reglas (idénticas a los `check` de la tabla):
 * - Nombre: 1–40 caracteres, guardado sin espacios al principio ni al final.
 *   Se cuentan puntos de código, como `char_length` en Postgres (UTF-8).
 * - Vehículo: uno de `VEHICLE_IDS`.
 * - Acabado: uno de `FINISH_IDS`.
 * - Colores: `#` y 6 dígitos hexadecimales, en mayúsculas o minúsculas.
 *
 * La entrada del usuario se normaliza antes de validar (nombre en NFC y
 * recortado; colores con `parseHexColor`, que acepta el valor sin `#` y lo
 * devuelve en mayúsculas), de modo que lo que se envía siempre cumple la regla
 * de la base de datos.
 */

import { isFinishId } from "@/lib/finishes";
import type { ColorZone, FinishId, ZoneColors } from "@/lib/finishes/types";
import { COLOR_ZONES, parseHexColor, ZONE_LABELS } from "@/lib/ui/colors";
import { VEHICLE_IDS, type VehicleId } from "@/lib/vehicles";

/** Máximo de vehículos por usuario (trigger `garage_vehicles_enforce_limit`). */
export const GARAGE_LIMIT = 20;

/** Longitud máxima del nombre, en caracteres. */
export const GARAGE_NAME_MAX_LENGTH = 40;

/** SQLSTATE y mensaje del error del trigger cuando el hangar está lleno. */
export const GARAGE_LIMIT_ERROR_CODE = "MS020";
export const GARAGE_LIMIT_ERROR_MESSAGE = "garage_limit_reached";

/** Regla de color de la tabla (`~ '^#[0-9A-Fa-f]{6}$'`). */
export const GARAGE_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** Columna de la tabla para cada zona de color. */
export const COLOR_COLUMNS = {
  body: "color_body",
  details: "color_detail",
  accent: "color_accent",
  lights: "color_lights",
} as const satisfies Readonly<Record<ColorZone, string>>;

export type ColorColumn = (typeof COLOR_COLUMNS)[ColorZone];

/** Fila de `public.garage_vehicles` tal como la devuelve Supabase. */
export interface GarageVehicleRow {
  readonly id: string;
  readonly user_id: string;
  readonly name: string;
  readonly vehicle: string;
  readonly finish: string;
  readonly color_body: string;
  readonly color_detail: string;
  readonly color_accent: string;
  readonly color_lights: string;
  readonly transform_count: number;
  readonly created_at: string;
  readonly updated_at: string;
}

/** Columnas que envía el cliente al guardar (`id`, `user_id` y fechas los pone la base de datos). */
export type GarageVehicleInsert = Pick<GarageVehicleRow, "name" | "vehicle" | "finish" | ColorColumn>;

/** Combinación que se guarda en el hangar, ya validada y normalizada. */
export interface GarageVehicleDraft {
  readonly name: string;
  readonly vehicle: VehicleId;
  readonly finish: FinishId;
  readonly colors: ZoneColors;
}

/** Vehículo del hangar en el modelo de la aplicación. */
export interface GarageVehicle extends GarageVehicleDraft {
  readonly id: string;
  readonly transformCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** Datos sin validar que llegan de la interfaz. */
export interface GarageVehicleInput {
  readonly name: string;
  readonly vehicle: string;
  readonly finish: string;
  readonly colors: Readonly<Record<ColorZone, string>>;
}

export type GarageField = "name" | "vehicle" | "finish" | ColorZone;

export type GarageValidation =
  | { readonly ok: true; readonly value: GarageVehicleDraft }
  | { readonly ok: false; readonly errors: Readonly<Partial<Record<GarageField, string>>> };

export const GARAGE_MESSAGES = {
  nameEmpty: "Escribe un nombre para el vehículo.",
  nameTooLong: `El nombre admite como máximo ${GARAGE_NAME_MAX_LENGTH} caracteres.`,
  vehicle: "El vehículo no es válido.",
  finish: "El acabado no es válido.",
  limit: `Tu hangar está lleno (${GARAGE_LIMIT} de ${GARAGE_LIMIT}). Borra un vehículo para guardar otro.`,
} as const;

/** Mensaje de error del color de una zona. */
export function colorErrorMessage(zone: ColorZone): string {
  return `El color de ${ZONE_LABELS[zone].toLowerCase()} debe ser un hexadecimal de 6 dígitos, por ejemplo #E4573D.`;
}

export function isVehicleId(value: unknown): value is VehicleId {
  return typeof value === "string" && (VEHICLE_IDS as readonly string[]).includes(value);
}

/** Número de caracteres como los cuenta `char_length` de Postgres (puntos de código). */
export function nameLength(name: string): number {
  return Array.from(name).length;
}

/** Nombre tal como se guarda: forma NFC y sin espacios en blanco al principio ni al final. */
export function normalizeGarageName(input: string): string {
  return input.normalize("NFC").trim();
}

/**
 * Regla de la tabla para un nombre ya guardado:
 * `name = btrim(name) and char_length(name) between 1 and 40`.
 */
export function isValidGarageName(name: string): boolean {
  const length = nameLength(name);
  return name === name.replace(/^ +| +$/g, "") && length >= 1 && length <= GARAGE_NAME_MAX_LENGTH;
}

/** Regla de la tabla para un color ya guardado. */
export function isGarageColor(value: unknown): value is string {
  return typeof value === "string" && GARAGE_COLOR_PATTERN.test(value);
}

/** Error de validación del nombre introducido, o `null` si es válido. */
export function nameError(input: string): string | null {
  const name = normalizeGarageName(input);
  if (nameLength(name) === 0) return GARAGE_MESSAGES.nameEmpty;
  if (!isValidGarageName(name)) return GARAGE_MESSAGES.nameTooLong;
  return null;
}

/** Valida y normaliza lo que se va a guardar en el hangar. */
export function validateGarageVehicle(input: GarageVehicleInput): GarageValidation {
  const errors: Partial<Record<GarageField, string>> = {};

  const name = normalizeGarageName(input.name);
  const nameMessage = nameError(name);
  if (nameMessage) errors.name = nameMessage;

  if (!isVehicleId(input.vehicle)) errors.vehicle = GARAGE_MESSAGES.vehicle;
  if (!isFinishId(input.finish)) errors.finish = GARAGE_MESSAGES.finish;

  const colors: Partial<Record<ColorZone, string>> = {};
  for (const zone of COLOR_ZONES) {
    const color = parseHexColor(input.colors[zone]);
    if (color && isGarageColor(color)) colors[zone] = color;
    else errors[zone] = colorErrorMessage(zone);
  }

  const { body, details, accent, lights } = colors;
  if (
    Object.keys(errors).length > 0 ||
    !isVehicleId(input.vehicle) ||
    !isFinishId(input.finish) ||
    body === undefined ||
    details === undefined ||
    accent === undefined ||
    lights === undefined
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: { name, vehicle: input.vehicle, finish: input.finish, colors: { body, details, accent, lights } },
  };
}

/** Columnas que se insertan para un vehículo validado. */
export function toInsertRow(draft: GarageVehicleDraft): GarageVehicleInsert {
  return {
    name: draft.name,
    vehicle: draft.vehicle,
    finish: draft.finish,
    color_body: draft.colors.body,
    color_detail: draft.colors.details,
    color_accent: draft.colors.accent,
    color_lights: draft.colors.lights,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Vehículo del hangar a partir de una fila de la base de datos, o `null` si la
 * fila no cumple el esquema. Los colores se devuelven en mayúsculas, como el
 * resto de la aplicación.
 */
export function parseGarageRow(row: unknown): GarageVehicle | null {
  if (!isRecord(row)) return null;
  const { id, name, vehicle, finish, transform_count, created_at, updated_at } = row;
  const body = row[COLOR_COLUMNS.body];
  const details = row[COLOR_COLUMNS.details];
  const accent = row[COLOR_COLUMNS.accent];
  const lights = row[COLOR_COLUMNS.lights];

  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    !isValidGarageName(name) ||
    !isVehicleId(vehicle) ||
    !isFinishId(finish) ||
    !isGarageColor(body) ||
    !isGarageColor(details) ||
    !isGarageColor(accent) ||
    !isGarageColor(lights) ||
    typeof transform_count !== "number" ||
    !Number.isInteger(transform_count) ||
    transform_count < 0 ||
    typeof created_at !== "string" ||
    typeof updated_at !== "string"
  ) {
    return null;
  }

  return {
    id,
    name,
    vehicle,
    finish,
    colors: {
      body: body.toUpperCase(),
      details: details.toUpperCase(),
      accent: accent.toUpperCase(),
      lights: lights.toUpperCase(),
    },
    transformCount: transform_count,
    createdAt: created_at,
    updatedAt: updated_at,
  };
}

/** `true` si el error de Supabase es el del límite de 20 vehículos. */
export function isGarageLimitError(error: unknown): boolean {
  if (!isRecord(error)) return false;
  return error.code === GARAGE_LIMIT_ERROR_CODE || error.message === GARAGE_LIMIT_ERROR_MESSAGE;
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { GARAGE_COLUMNS, GARAGE_TABLE, INCREMENT_TRANSFORM_RPC } from "@/lib/garage/backend";
import { GARAGE_LIMIT, GARAGE_LIMIT_ERROR_CODE, GARAGE_LIMIT_ERROR_MESSAGE } from "@/lib/garage/schema";

/**
 * RLS de `public.garage_vehicles` contra el proyecto real, con dos usuarios
 * de prueba que inician sesión de verdad (clave publicable, como la app):
 *
 * - A crea un vehículo; B no lo ve, no lo modifica, no lo borra, no sube su
 *   contador y no puede insertar en nombre de A; `anon` no lee nada.
 * - Controles positivos: cada usuario sí lee, modifica y cuenta lo suyo
 *   (una prueba que fallara siempre no demostraría nada).
 * - El límite de 20 se aplica con el error `MS020`.
 *
 * Solo se activa con las seis variables; si falta alguna se omite con un
 * aviso (no pasa en falso). Los datos creados llevan el prefijo `RLS ` y se
 * borran al final (y al principio, por si una ejecución anterior se cortó).
 */

const URL_VAR = "NEXT_PUBLIC_SUPABASE_URL";
const KEY_VAR = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
const REQUIRED = [
  URL_VAR,
  KEY_VAR,
  "RLS_USER_A_EMAIL",
  "RLS_USER_A_PASSWORD",
  "RLS_USER_B_EMAIL",
  "RLS_USER_B_PASSWORD",
] as const;

function env(name: (typeof REQUIRED)[number]): string {
  return process.env[name]?.trim() ?? "";
}

const missing = REQUIRED.filter((name) => env(name) === "");
if (missing.length > 0) {
  console.warn(
    `[test:rls] Prueba de RLS OMITIDA: faltan las variables ${missing.join(", ")}. ` +
      "No se ha comprobado nada contra el proyecto real.",
  );
}

/** Prefijo de los datos de prueba (los nombres caben en 40 caracteres). */
const PREFIX = "RLS ";
const RUN = `${PREFIX}${Date.now().toString(36)}`;

const BASE_ROW = {
  vehicle: "car",
  finish: "neon",
  color_body: "#E4573D",
  color_detail: "#1f2a44",
  color_accent: "#FFD166",
  color_lights: "#7af0ff",
} as const;

function newClient(): SupabaseClient {
  return createClient(env(URL_VAR), env(KEY_VAR), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function signedIn(email: string, password: string): Promise<{ client: SupabaseClient; id: string }> {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new Error(`No se ha podido iniciar sesión con un usuario de prueba: ${error?.message}`);
  return { client, id: data.user.id };
}

async function removeTestRows(client: SupabaseClient): Promise<void> {
  const { error } = await client.from(GARAGE_TABLE).delete().like("name", `${PREFIX}%`);
  if (error) throw new Error(`Limpieza fallida: ${error.message}`);
}

async function countOwn(client: SupabaseClient): Promise<number> {
  const { count, error } = await client.from(GARAGE_TABLE).select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

describe.skipIf(missing.length > 0)("RLS de public.garage_vehicles con dos usuarios reales", () => {
  let a: { client: SupabaseClient; id: string };
  let b: { client: SupabaseClient; id: string };
  let anon: SupabaseClient;
  /** Vehículo de A sobre el que B intenta actuar. */
  let aRowId = "";

  beforeAll(async () => {
    a = await signedIn(env("RLS_USER_A_EMAIL"), env("RLS_USER_A_PASSWORD"));
    b = await signedIn(env("RLS_USER_B_EMAIL"), env("RLS_USER_B_PASSWORD"));
    anon = newClient();
    await removeTestRows(a.client);
    await removeTestRows(b.client);

    const { data, error } = await a.client
      .from(GARAGE_TABLE)
      .insert({ ...BASE_ROW, name: `${RUN} de A` })
      .select(GARAGE_COLUMNS)
      .single();
    expect(error).toBeNull();
    aRowId = (data as { id: string } | null)?.id ?? "";
  });

  afterAll(async () => {
    if (!a || !b) return;
    await removeTestRows(a.client);
    await removeTestRows(b.client);
    const left = await a.client.from(GARAGE_TABLE).select("id").like("name", `${PREFIX}%`);
    const leftB = await b.client.from(GARAGE_TABLE).select("id").like("name", `${PREFIX}%`);
    await a.client.auth.signOut();
    await b.client.auth.signOut();
    expect(left.data ?? [], "quedan datos de prueba de A").toHaveLength(0);
    expect(leftB.data ?? [], "quedan datos de prueba de B").toHaveLength(0);
  });

  it("los dos usuarios de prueba son personas distintas", () => {
    expect(a.id).not.toBe(b.id);
  });

  it("A crea su vehículo con su user_id por defecto y lo lee (control positivo)", async () => {
    expect(aRowId).not.toBe("");
    const { data, error } = await a.client.from(GARAGE_TABLE).select(GARAGE_COLUMNS).eq("id", aRowId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({ user_id: a.id, name: `${RUN} de A`, transform_count: 0 });
  });

  it("B no ve el vehículo de A, pero sí el suyo", async () => {
    const byId = await b.client.from(GARAGE_TABLE).select("id").eq("id", aRowId);
    expect(byId.error).toBeNull();
    expect(byId.data).toEqual([]);

    const all = await b.client.from(GARAGE_TABLE).select("id,user_id");
    expect(all.error).toBeNull();
    expect((all.data ?? []).filter((row) => row.user_id === a.id)).toEqual([]);

    const own = await b.client
      .from(GARAGE_TABLE)
      .insert({ ...BASE_ROW, name: `${RUN} de B` })
      .select("id,user_id")
      .single();
    expect(own.error).toBeNull();
    expect(own.data?.user_id).toBe(b.id);
    const ownRead = await b.client.from(GARAGE_TABLE).select("id").eq("id", own.data?.id ?? "");
    expect(ownRead.data).toHaveLength(1);
  });

  it("B no puede modificar el vehículo de A (0 filas) y A lo conserva intacto", async () => {
    const update = await b.client
      .from(GARAGE_TABLE)
      .update({ name: `${RUN} robado`, transform_count: 99 })
      .eq("id", aRowId)
      .select("id");
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const check = await a.client.from(GARAGE_TABLE).select("name,transform_count").eq("id", aRowId).single();
    expect(check.data).toEqual({ name: `${RUN} de A`, transform_count: 0 });
  });

  it("B no puede borrar el vehículo de A (0 filas)", async () => {
    const removal = await b.client.from(GARAGE_TABLE).delete().eq("id", aRowId).select("id");
    expect(removal.error).toBeNull();
    expect(removal.data).toEqual([]);
    const check = await a.client.from(GARAGE_TABLE).select("id").eq("id", aRowId);
    expect(check.data).toHaveLength(1);
  });

  it("B no puede subir el contador de A con la RPC (devuelve null y no cambia nada)", async () => {
    const rpc = await b.client.rpc(INCREMENT_TRANSFORM_RPC, { vehicle_id: aRowId });
    expect(rpc.error).toBeNull();
    expect(rpc.data).toBeNull();
    const check = await a.client.from(GARAGE_TABLE).select("transform_count").eq("id", aRowId).single();
    expect(check.data?.transform_count).toBe(0);
  });

  it("B no puede insertar un vehículo con el user_id de A", async () => {
    const insert = await b.client
      .from(GARAGE_TABLE)
      .insert({ ...BASE_ROW, name: `${RUN} intruso`, user_id: a.id })
      .select("id");
    expect(insert.error?.code).toBe("42501");
    const check = await a.client.from(GARAGE_TABLE).select("id").eq("name", `${RUN} intruso`);
    expect(check.data).toEqual([]);
  });

  it("B no puede pasar su propio vehículo a A", async () => {
    const own = await b.client.from(GARAGE_TABLE).select("id").eq("name", `${RUN} de B`).single();
    expect(own.error).toBeNull();
    const update = await b.client
      .from(GARAGE_TABLE)
      .update({ user_id: a.id })
      .eq("id", own.data?.id ?? "")
      .select("id");
    expect(update.error?.code).toBe("42501");
    const check = await a.client.from(GARAGE_TABLE).select("id").eq("name", `${RUN} de B`);
    expect(check.data).toEqual([]);
  });

  it("sin sesión (anon) no se lee, no se inserta y no se ejecuta la RPC", async () => {
    const read = await anon.from(GARAGE_TABLE).select("id");
    expect(read.data ?? []).toEqual([]);
    expect(read.error?.code).toBe("42501");

    const insert = await anon.from(GARAGE_TABLE).insert({ ...BASE_ROW, name: `${RUN} anónimo`, user_id: a.id });
    expect(insert.error?.code).toBe("42501");

    const rpc = await anon.rpc(INCREMENT_TRANSFORM_RPC, { vehicle_id: aRowId });
    expect(rpc.error).not.toBeNull();
    expect(rpc.data).toBeNull();
  });

  it("A sí sube su propio contador con la RPC (control positivo)", async () => {
    const first = await a.client.rpc(INCREMENT_TRANSFORM_RPC, { vehicle_id: aRowId });
    expect(first.error).toBeNull();
    expect(first.data).toBe(1);
    const second = await a.client.rpc(INCREMENT_TRANSFORM_RPC, { vehicle_id: aRowId });
    expect(second.data).toBe(2);
  });

  it(`el límite de ${GARAGE_LIMIT} vehículos se aplica: el 21 falla con ${GARAGE_LIMIT_ERROR_CODE}`, async () => {
    const before = await countOwn(a.client);
    expect(before).toBeLessThanOrEqual(GARAGE_LIMIT);
    const missingRows = GARAGE_LIMIT - before;
    if (missingRows > 0) {
      const rows = Array.from({ length: missingRows }, (_, index) => ({ ...BASE_ROW, name: `${RUN} lote ${index + 1}` }));
      const fill = await a.client.from(GARAGE_TABLE).insert(rows);
      expect(fill.error).toBeNull();
    }
    expect(await countOwn(a.client)).toBe(GARAGE_LIMIT);

    const extra = await a.client.from(GARAGE_TABLE).insert({ ...BASE_ROW, name: `${RUN} vigésimo primero` });
    expect(extra.error?.code).toBe(GARAGE_LIMIT_ERROR_CODE);
    expect(extra.error?.message).toBe(GARAGE_LIMIT_ERROR_MESSAGE);
    expect(await countOwn(a.client)).toBe(GARAGE_LIMIT);

    // El límite es por usuario: B sigue pudiendo guardar.
    const otherUser = await b.client.from(GARAGE_TABLE).insert({ ...BASE_ROW, name: `${RUN} B tras el límite` });
    expect(otherUser.error).toBeNull();
  });
});

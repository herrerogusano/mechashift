/**
 * Acceso al hangar y a la sesión: una interfaz pequeña (`GarageBackend`) y su
 * implementación con Supabase. El almacén del hangar (`store.ts`) solo conoce
 * la interfaz, así que se prueba con un doble en memoria; la implementación
 * real se prueba contra el proyecto en `npm run test:rls` y en las E2E.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { authErrorMessage, type Credentials } from "./auth";
import {
  GARAGE_LIMIT_ERROR_CODE,
  GARAGE_MESSAGES,
  isGarageLimitError,
  parseGarageRow,
  toInsertRow,
  type GarageVehicle,
  type GarageVehicleDraft,
} from "./schema";

export const GARAGE_TABLE = "garage_vehicles";
export const GARAGE_COLUMNS =
  "id,user_id,name,vehicle,finish,color_body,color_detail,color_accent,color_lights,transform_count,created_at,updated_at";
export const INCREMENT_TRANSFORM_RPC = "increment_transform";

export interface GarageUser {
  readonly id: string;
  readonly email: string;
}

export type GarageFailure = "limit" | "session" | "network" | "unknown";

export const GARAGE_FAILURE_MESSAGES: Readonly<Record<GarageFailure, string>> = {
  limit: GARAGE_MESSAGES.limit,
  session: "Tu sesión ha caducado. Vuelve a entrar para usar el hangar.",
  network: "No se ha podido conectar con el hangar. Comprueba la conexión y vuelve a probar.",
  unknown: "No se ha podido completar la operación en el hangar. Vuelve a probar.",
};

export type Outcome<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

export type GarageOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly failure: GarageFailure };

export interface GarageBackend {
  /** Avisa con el usuario actual al suscribirse y en cada cambio de sesión. Devuelve la baja. */
  onUserChange(listener: (user: GarageUser | null) => void): () => void;
  signIn(credentials: Credentials): Promise<Outcome<GarageUser>>;
  signUp(credentials: Credentials): Promise<Outcome<GarageUser>>;
  signOut(): Promise<void>;
  list(): Promise<GarageOutcome<GarageVehicle[]>>;
  save(draft: GarageVehicleDraft): Promise<GarageOutcome<GarageVehicle>>;
  /** `true` si se ha borrado una fila. */
  remove(id: string): Promise<GarageOutcome<boolean>>;
  /** Nuevo valor del contador, o `null` si el vehículo ya no existe o no es del usuario. */
  incrementTransform(id: string): Promise<GarageOutcome<number | null>>;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/** Tipo de fallo de una operación de datos (error de PostgREST o de red). */
export function classifyGarageError(error: unknown): GarageFailure {
  if (isGarageLimitError(error)) return "limit";
  const code = field(error, "code");
  const message = String(field(error, "message") ?? "");
  if (code === "42501" || code === "PGRST301" || code === "PGRST303") return "session";
  if (/fetch|network|load failed/i.test(message) && code !== GARAGE_LIMIT_ERROR_CODE) return "network";
  return "unknown";
}

function toUser(user: { readonly id: string; readonly email?: string | null } | null | undefined): GarageUser | null {
  return user ? { id: user.id, email: user.email ?? "" } : null;
}

/** Implementación con un cliente de Supabase (navegador o Node). */
export function supabaseBackend(client: SupabaseClient): GarageBackend {
  return {
    onUserChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        // Fuera de la retrollamada: llamar a Supabase dentro de ella puede bloquear el cliente.
        setTimeout(() => listener(toUser(session?.user)), 0);
      });
      return () => data.subscription.unsubscribe();
    },

    async signIn({ email, password }) {
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      const user = toUser(data.user);
      if (error || !user) return { ok: false, message: authErrorMessage(error) };
      return { ok: true, value: user };
    },

    async signUp({ email, password }) {
      const { data, error } = await client.auth.signUp({ email: email.trim(), password });
      if (error) return { ok: false, message: authErrorMessage(error) };
      // Sin confirmación por correo, el registro devuelve ya la sesión. Sin sesión, el
      // proyecto exige confirmar el correo (o el correo ya existía): no se ha entrado.
      const user = toUser(data.session?.user);
      if (!user) return { ok: false, message: authErrorMessage({ code: "email_not_confirmed" }) };
      return { ok: true, value: user };
    },

    async signOut() {
      await client.auth.signOut();
    },

    async list() {
      const { data, error } = await client
        .from(GARAGE_TABLE)
        .select(GARAGE_COLUMNS)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      if (error) return { ok: false, failure: classifyGarageError(error) };
      const rows: readonly unknown[] = Array.isArray(data) ? data : [];
      const entries = rows.map(parseGarageRow).filter((entry): entry is GarageVehicle => entry !== null);
      return { ok: true, value: entries };
    },

    async save(draft) {
      const { data, error } = await client.from(GARAGE_TABLE).insert(toInsertRow(draft)).select(GARAGE_COLUMNS).single();
      if (error) return { ok: false, failure: classifyGarageError(error) };
      const entry = parseGarageRow(data);
      return entry ? { ok: true, value: entry } : { ok: false, failure: "unknown" };
    },

    async remove(id) {
      const { data, error } = await client.from(GARAGE_TABLE).delete().eq("id", id).select("id");
      if (error) return { ok: false, failure: classifyGarageError(error) };
      return { ok: true, value: Array.isArray(data) && data.length > 0 };
    },

    async incrementTransform(id) {
      const { data, error } = await client.rpc(INCREMENT_TRANSFORM_RPC, { vehicle_id: id });
      if (error) return { ok: false, failure: classifyGarageError(error) };
      return { ok: true, value: typeof data === "number" ? data : null };
    },
  };
}

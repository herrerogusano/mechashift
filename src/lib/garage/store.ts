/**
 * Estado del hangar en el cliente: sesión, lista de vehículos guardados y
 * vehículo activo (el cargado o recién guardado, cuyo contador sube al
 * completar una transformación). Independiente de React: la interfaz se
 * suscribe con `useSyncExternalStore`.
 */

import type { AuthMode, Credentials } from "./auth";
import { GARAGE_FAILURE_MESSAGES, type GarageBackend, type GarageUser, type Outcome } from "./backend";
import {
  validateGarageVehicle,
  type GarageField,
  type GarageVehicle,
  type GarageVehicleInput,
} from "./schema";
import { sameCombination, sortByCreation, type Combination } from "./slots";

/**
 * - `unavailable`: Supabase no está configurado; el hangar no se puede usar.
 * - `loading`: todavía no se sabe si hay sesión.
 */
export type GarageStatus = "unavailable" | "loading" | "signed-out" | "signed-in";

export type ListStatus = "idle" | "loading" | "ready" | "error";

export interface GarageState {
  readonly status: GarageStatus;
  readonly user: GarageUser | null;
  readonly entries: readonly GarageVehicle[];
  readonly listStatus: ListStatus;
  readonly listMessage: string | null;
  /** Vehículo cargado o recién guardado. */
  readonly activeId: string | null;
}

export type SaveResult =
  | { readonly ok: true; readonly entry: GarageVehicle }
  | {
      readonly ok: false;
      readonly fieldErrors: Readonly<Partial<Record<GarageField, string>>>;
      readonly message: string | null;
    };

const INITIAL_SIGNED_OUT: Omit<GarageState, "status"> = {
  user: null,
  entries: [],
  listStatus: "idle",
  listMessage: null,
  activeId: null,
};

export class GarageStore {
  private state: GarageState;
  private readonly listeners = new Set<() => void>();
  /** Identifica la última carga de la lista: las respuestas antiguas se descartan. */
  private listRequest = 0;

  private backend: GarageBackend | null = null;

  /**
   * `createBackend` es `null` si Supabase no está configurado. El backend se
   * crea en `start()`, ya en el navegador (no durante el render del servidor).
   */
  constructor(private readonly createBackend: (() => GarageBackend | null) | null) {
    this.state = { ...INITIAL_SIGNED_OUT, status: createBackend ? "loading" : "unavailable" };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): GarageState => this.state;

  private set(patch: Partial<GarageState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  /** Empieza a seguir la sesión. Devuelve la función que deja de seguirla. */
  start(): () => void {
    this.backend ??= this.createBackend?.() ?? null;
    if (!this.backend) {
      if (this.state.status !== "unavailable") this.set({ ...INITIAL_SIGNED_OUT, status: "unavailable" });
      return () => {};
    }
    return this.backend.onUserChange((user) => this.setUser(user));
  }

  private setUser(user: GarageUser | null): void {
    if (!user) {
      this.listRequest += 1;
      this.set({ ...INITIAL_SIGNED_OUT, status: "signed-out" });
      return;
    }
    // Refrescos del token y avisos repetidos del mismo usuario: no se recarga la lista.
    if (this.state.status === "signed-in" && this.state.user?.id === user.id) return;
    this.set({ ...INITIAL_SIGNED_OUT, status: "signed-in", user });
    void this.reload();
  }

  async authenticate(mode: AuthMode, credentials: Credentials): Promise<Outcome<GarageUser>> {
    if (!this.backend) return { ok: false, message: GARAGE_FAILURE_MESSAGES.unknown };
    const result =
      mode === "sign-in" ? await this.backend.signIn(credentials) : await this.backend.signUp(credentials);
    if (result.ok) this.setUser(result.value);
    return result;
  }

  async signOut(): Promise<void> {
    if (!this.backend) return;
    await this.backend.signOut();
    this.setUser(null);
  }

  async reload(): Promise<void> {
    if (!this.backend || this.state.status !== "signed-in") return;
    const request = ++this.listRequest;
    this.set({ listStatus: "loading", listMessage: null });
    const result = await this.backend.list();
    if (request !== this.listRequest) return;
    if (result.ok) {
      const entries = sortByCreation(result.value);
      const activeId = entries.some((entry) => entry.id === this.state.activeId) ? this.state.activeId : null;
      this.set({ entries, listStatus: "ready", listMessage: null, activeId });
    } else {
      this.set({ listStatus: "error", listMessage: GARAGE_FAILURE_MESSAGES[result.failure] });
    }
  }

  async save(input: GarageVehicleInput): Promise<SaveResult> {
    const validation = validateGarageVehicle(input);
    if (!validation.ok) return { ok: false, fieldErrors: validation.errors, message: null };
    if (!this.backend || this.state.status !== "signed-in") {
      return { ok: false, fieldErrors: {}, message: GARAGE_FAILURE_MESSAGES.session };
    }
    const result = await this.backend.save(validation.value);
    if (!result.ok) return { ok: false, fieldErrors: {}, message: GARAGE_FAILURE_MESSAGES[result.failure] };
    const entry = result.value;
    this.set({
      entries: sortByCreation([...this.state.entries.filter((e) => e.id !== entry.id), entry]),
      activeId: entry.id,
    });
    return { ok: true, entry };
  }

  async remove(id: string): Promise<Outcome<void>> {
    if (!this.backend) return { ok: false, message: GARAGE_FAILURE_MESSAGES.unknown };
    const result = await this.backend.remove(id);
    if (!result.ok) return { ok: false, message: GARAGE_FAILURE_MESSAGES[result.failure] };
    this.set({
      entries: this.state.entries.filter((entry) => entry.id !== id),
      activeId: this.state.activeId === id ? null : this.state.activeId,
    });
    return { ok: true, value: undefined };
  }

  /** Marca el vehículo cargado del hangar (o ninguno). */
  setActive(id: string | null): void {
    if (id !== null && !this.state.entries.some((entry) => entry.id === id)) return;
    if (id !== this.state.activeId) this.set({ activeId: id });
  }

  /**
   * Al completar una transformación: si el taller muestra el vehículo activo
   * (misma combinación), sube su contador en la base de datos y en la lista.
   * Devuelve el nuevo valor, o `null` si no había nada que contar.
   */
  async recordTransform(current: Combination): Promise<number | null> {
    const { activeId, entries } = this.state;
    const entry = entries.find((candidate) => candidate.id === activeId);
    if (!this.backend || !entry || !sameCombination(entry, current)) return null;
    const result = await this.backend.incrementTransform(entry.id);
    if (!result.ok) return null;
    if (result.value === null) {
      // El vehículo ya no existe (borrado desde otra pestaña): se actualiza la lista.
      this.set({ activeId: null });
      void this.reload();
      return null;
    }
    const count = result.value;
    this.set({
      entries: this.state.entries.map((candidate) =>
        candidate.id === entry.id ? { ...candidate, transformCount: count } : candidate,
      ),
    });
    return count;
  }
}

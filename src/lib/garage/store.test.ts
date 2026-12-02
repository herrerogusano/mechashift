import { describe, expect, it } from "vitest";

import type { Credentials } from "./auth";
import type { GarageBackend, GarageFailure, GarageOutcome, GarageUser, Outcome } from "./backend";
import { GARAGE_FAILURE_MESSAGES } from "./backend";
import type { GarageVehicle, GarageVehicleDraft } from "./schema";
import { GarageStore } from "./store";

const ANA: GarageUser = { id: "user-ana", email: "ana.núñez@ejemplo.es" };
const BEA: GarageUser = { id: "user-bea", email: "bea@ejemplo.es" };

const COLORS = { body: "#E4573D", details: "#1F2A44", accent: "#FFD166", lights: "#7AF0FF" } as const;

function vehicle(id: string, createdAt: string, patch: Partial<GarageVehicle> = {}): GarageVehicle {
  return {
    id,
    name: `Vehículo ${id}`,
    vehicle: "car",
    finish: "neon",
    colors: COLORS,
    transformCount: 0,
    createdAt,
    updatedAt: createdAt,
    ...patch,
  };
}

/** Doble en memoria del backend: guarda filas por usuario y deja forzar fallos. */
class FakeBackend implements GarageBackend {
  user: GarageUser | null = null;
  rows = new Map<string, GarageVehicle[]>();
  failNext: GarageFailure | null = null;
  calls: string[] = [];
  private listeners = new Set<(user: GarageUser | null) => void>();
  private nextId = 1;
  passwords = new Map<string, { user: GarageUser; password: string }>([
    [ANA.email, { user: ANA, password: "secreta-1" }],
  ]);

  emit(user: GarageUser | null) {
    this.user = user;
    for (const listener of this.listeners) listener(user);
  }

  onUserChange(listener: (user: GarageUser | null) => void) {
    this.listeners.add(listener);
    listener(this.user);
    return () => this.listeners.delete(listener);
  }

  private fail<T>(): GarageOutcome<T> | null {
    if (!this.failNext) return null;
    const failure = this.failNext;
    this.failNext = null;
    return { ok: false, failure };
  }

  async signIn({ email, password }: Credentials): Promise<Outcome<GarageUser>> {
    this.calls.push("signIn");
    const account = this.passwords.get(email);
    if (!account || account.password !== password) return { ok: false, message: "Correo o contraseña incorrectos." };
    this.user = account.user;
    return { ok: true, value: account.user };
  }

  async signUp({ email }: Credentials): Promise<Outcome<GarageUser>> {
    this.calls.push("signUp");
    if (this.passwords.has(email)) return { ok: false, message: "Ya existe una cuenta con este correo." };
    const user = { id: `user-${email}`, email };
    this.user = user;
    return { ok: true, value: user };
  }

  async signOut() {
    this.calls.push("signOut");
    this.user = null;
  }

  private own(): GarageVehicle[] {
    return this.rows.get(this.user?.id ?? "") ?? [];
  }

  async list(): Promise<GarageOutcome<GarageVehicle[]>> {
    this.calls.push("list");
    return this.fail() ?? { ok: true, value: [...this.own()].reverse() };
  }

  async save(draft: GarageVehicleDraft): Promise<GarageOutcome<GarageVehicle>> {
    this.calls.push("save");
    const failed = this.fail<GarageVehicle>();
    if (failed) return failed;
    const entry = vehicle(`n${this.nextId++}`, `2026-12-02T10:00:0${this.nextId}Z`, { ...draft });
    this.rows.set(this.user?.id ?? "", [...this.own(), entry]);
    return { ok: true, value: entry };
  }

  async remove(id: string): Promise<GarageOutcome<boolean>> {
    this.calls.push("remove");
    const failed = this.fail<boolean>();
    if (failed) return failed;
    const before = this.own();
    this.rows.set(
      this.user?.id ?? "",
      before.filter((row) => row.id !== id),
    );
    return { ok: true, value: before.length !== this.own().length };
  }

  async incrementTransform(id: string): Promise<GarageOutcome<number | null>> {
    this.calls.push(`increment:${id}`);
    const failed = this.fail<number | null>();
    if (failed) return failed;
    const row = this.own().find((candidate) => candidate.id === id);
    if (!row) return { ok: true, value: null };
    const updated = { ...row, transformCount: row.transformCount + 1 };
    this.rows.set(
      this.user?.id ?? "",
      this.own().map((candidate) => (candidate.id === id ? updated : candidate)),
    );
    return { ok: true, value: updated.transformCount };
  }
}

async function settle() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

function startedStore(backend: FakeBackend) {
  const store = new GarageStore(() => backend);
  const stop = store.start();
  return { store, stop };
}

describe("estado del hangar", () => {
  it("sin Supabase está «unavailable» y no intenta nada", async () => {
    const store = new GarageStore(null);
    expect(store.getState().status).toBe("unavailable");
    store.start();
    expect(store.getState().status).toBe("unavailable");
    const result = await store.save({ name: "Rayo", vehicle: "car", finish: "neon", colors: COLORS });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe(GARAGE_FAILURE_MESSAGES.session);
  });

  it("si el cliente no se puede crear, pasa a «unavailable» al empezar", () => {
    const store = new GarageStore(() => null);
    expect(store.getState().status).toBe("loading");
    store.start();
    expect(store.getState().status).toBe("unavailable");
  });

  it("empieza en «loading» y pasa a «signed-out» sin sesión", () => {
    const backend = new FakeBackend();
    const store = new GarageStore(() => backend);
    expect(store.getState().status).toBe("loading");
    store.start();
    expect(store.getState()).toMatchObject({ status: "signed-out", user: null, entries: [] });
  });

  it("con sesión carga la lista ordenada por fecha de creación", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    backend.rows.set(ANA.id, [
      vehicle("b", "2026-12-02T09:00:00Z"),
      vehicle("a", "2026-12-01T09:00:00Z"),
      vehicle("c", "2026-12-03T09:00:00Z"),
    ]);
    const { store } = startedStore(backend);
    await settle();
    expect(store.getState().status).toBe("signed-in");
    expect(store.getState().listStatus).toBe("ready");
    expect(store.getState().entries.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });

  it("los avisos repetidos del mismo usuario (refresco del token) no recargan la lista", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    startedStore(backend);
    await settle();
    backend.emit(ANA);
    backend.emit(ANA);
    await settle();
    expect(backend.calls.filter((call) => call === "list")).toHaveLength(1);
  });

  it("al cambiar de usuario se vacía la lista y el vehículo activo, y se carga la del nuevo", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    backend.rows.set(ANA.id, [vehicle("a1", "2026-12-01T09:00:00Z")]);
    backend.rows.set(BEA.id, [vehicle("b1", "2026-12-01T09:00:00Z")]);
    const { store } = startedStore(backend);
    await settle();
    store.setActive("a1");
    backend.emit(BEA);
    expect(store.getState()).toMatchObject({ user: BEA, activeId: null });
    await settle();
    expect(store.getState().entries.map((entry) => entry.id)).toEqual(["b1"]);
  });

  it("un error al cargar la lista deja el mensaje en español", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    backend.failNext = "network";
    const { store } = startedStore(backend);
    await settle();
    expect(store.getState().listStatus).toBe("error");
    expect(store.getState().listMessage).toBe(GARAGE_FAILURE_MESSAGES.network);
  });
});

describe("entrar, crear cuenta y salir", () => {
  it("entrar con credenciales correctas abre la sesión y carga la lista", async () => {
    const backend = new FakeBackend();
    const { store } = startedStore(backend);
    const result = await store.authenticate("sign-in", { email: ANA.email, password: "secreta-1" });
    expect(result.ok).toBe(true);
    expect(store.getState()).toMatchObject({ status: "signed-in", user: ANA });
    await settle();
    expect(backend.calls).toContain("list");
  });

  it("credenciales incorrectas no cambian el estado", async () => {
    const backend = new FakeBackend();
    const { store } = startedStore(backend);
    const result = await store.authenticate("sign-in", { email: ANA.email, password: "otra" });
    expect(result).toEqual({ ok: false, message: "Correo o contraseña incorrectos." });
    expect(store.getState().status).toBe("signed-out");
  });

  it("crear cuenta entra directamente (sin confirmación por correo)", async () => {
    const backend = new FakeBackend();
    const { store } = startedStore(backend);
    const result = await store.authenticate("sign-up", { email: "nuevo@ejemplo.es", password: "abcdef" });
    expect(result.ok).toBe(true);
    expect(store.getState().status).toBe("signed-in");
    expect(backend.calls).toContain("signUp");
  });

  it("salir vacía el hangar en pantalla", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    backend.rows.set(ANA.id, [vehicle("a1", "2026-12-01T09:00:00Z")]);
    const { store } = startedStore(backend);
    await settle();
    await store.signOut();
    expect(store.getState()).toMatchObject({ status: "signed-out", entries: [], activeId: null });
  });
});

describe("guardar, borrar y cargar", () => {
  async function signedInStore() {
    const backend = new FakeBackend();
    backend.user = ANA;
    const { store } = startedStore(backend);
    await settle();
    return { backend, store };
  }

  it("guardar valida antes de llamar al backend", async () => {
    const { backend, store } = await signedInStore();
    const result = await store.save({ name: "   ", vehicle: "car", finish: "neon", colors: COLORS });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.fieldErrors.name).toBe("Escribe un nombre para el vehículo.");
    expect(backend.calls).not.toContain("save");
  });

  it("guardar añade el vehículo (nombre recortado, colores normalizados) y lo marca como activo", async () => {
    const { store } = await signedInStore();
    const result = await store.save({
      name: "  Furgón Ñandú  ",
      vehicle: "car",
      finish: "comic",
      colors: { body: "#e4573d", details: "1f2a44", accent: "#FFD166", lights: "#7af0ff" },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.entry.name).toBe("Furgón Ñandú");
    expect(result.entry.colors).toEqual(COLORS);
    expect(store.getState().entries).toHaveLength(1);
    expect(store.getState().activeId).toBe(result.entry.id);
  });

  it("con el hangar lleno, guardar devuelve el mensaje del límite", async () => {
    const { backend, store } = await signedInStore();
    backend.failNext = "limit";
    const result = await store.save({ name: "Vigésimo primero", vehicle: "car", finish: "neon", colors: COLORS });
    expect(result).toEqual({ ok: false, fieldErrors: {}, message: GARAGE_FAILURE_MESSAGES.limit });
    expect(GARAGE_FAILURE_MESSAGES.limit).toContain("20 de 20");
  });

  it("borrar quita el vehículo y, si era el activo, deja de serlo", async () => {
    const { store } = await signedInStore();
    const saved = await store.save({ name: "Rayo", vehicle: "car", finish: "neon", colors: COLORS });
    if (!saved.ok) throw new Error("no se guardó");
    const result = await store.remove(saved.entry.id);
    expect(result.ok).toBe(true);
    expect(store.getState()).toMatchObject({ entries: [], activeId: null });
  });

  it("si borrar falla, el vehículo sigue en la lista", async () => {
    const { backend, store } = await signedInStore();
    const saved = await store.save({ name: "Rayo", vehicle: "car", finish: "neon", colors: COLORS });
    if (!saved.ok) throw new Error("no se guardó");
    backend.failNext = "network";
    const result = await store.remove(saved.entry.id);
    expect(result).toEqual({ ok: false, message: GARAGE_FAILURE_MESSAGES.network });
    expect(store.getState().entries).toHaveLength(1);
  });

  it("setActive ignora ids que no están en el hangar", async () => {
    const { store } = await signedInStore();
    store.setActive("no-existe");
    expect(store.getState().activeId).toBeNull();
  });
});

describe("contador de transformaciones", () => {
  async function storeWithActive() {
    const backend = new FakeBackend();
    backend.user = ANA;
    const { store } = startedStore(backend);
    await settle();
    const saved = await store.save({ name: "Rayo", vehicle: "car", finish: "neon", colors: COLORS });
    if (!saved.ok) throw new Error("no se guardó");
    return { backend, store, id: saved.entry.id };
  }

  it("sube el contador del vehículo activo si el taller muestra su combinación", async () => {
    const { backend, store, id } = await storeWithActive();
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: COLORS })).toBe(1);
    // Los colores en minúsculas son la misma combinación.
    const lower = { body: "#e4573d", details: "#1f2a44", accent: "#ffd166", lights: "#7af0ff" };
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: lower })).toBe(2);
    expect(store.getState().entries[0]?.transformCount).toBe(2);
    expect(backend.calls.filter((call) => call === `increment:${id}`)).toHaveLength(2);
  });

  it("no cuenta si se ha cambiado el acabado o un color tras cargarlo", async () => {
    const { backend, store } = await storeWithActive();
    expect(await store.recordTransform({ vehicle: "car", finish: "comic", colors: COLORS })).toBeNull();
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: { ...COLORS, accent: "#000000" } })).toBeNull();
    expect(backend.calls.some((call) => call.startsWith("increment"))).toBe(false);
  });

  it("sin vehículo activo no cuenta", async () => {
    const backend = new FakeBackend();
    backend.user = ANA;
    const { store } = startedStore(backend);
    await settle();
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: COLORS })).toBeNull();
    expect(backend.calls.some((call) => call.startsWith("increment"))).toBe(false);
  });

  it("si el vehículo ya no existe (borrado en otra pestaña), deja de estar activo y recarga la lista", async () => {
    const { backend, store } = await storeWithActive();
    backend.rows.set(ANA.id, []);
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: COLORS })).toBeNull();
    await settle();
    expect(store.getState()).toMatchObject({ activeId: null, entries: [] });
  });

  it("un fallo de red al contar no rompe nada ni cambia el contador", async () => {
    const { backend, store } = await storeWithActive();
    backend.failNext = "network";
    expect(await store.recordTransform({ vehicle: "car", finish: "neon", colors: COLORS })).toBeNull();
    expect(store.getState().entries[0]?.transformCount).toBe(0);
  });
});

describe("suscripción", () => {
  it("avisa a los suscriptores en cada cambio y deja de hacerlo al darse de baja", async () => {
    const backend = new FakeBackend();
    const store = new GarageStore(() => backend);
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    store.start();
    expect(calls).toBeGreaterThan(0);
    const before = calls;
    unsubscribe();
    await store.authenticate("sign-in", { email: ANA.email, password: "secreta-1" });
    expect(calls).toBe(before);
  });
});

import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Acabados en el orden del selector y de la tecla A, con su nombre visible.
 * Se duplican aquí a propósito: la prueba comprueba la interfaz, no importa la
 * aplicación.
 */
export const FINISHES = [
  { id: "low-poly-plano", name: "Low-poly plano" },
  { id: "metalico-pulido", name: "Metálico pulido" },
  { id: "comic", name: "Cel-shading de cómic" },
  { id: "neon", name: "Neón sci-fi" },
  { id: "juguete", name: "Juguete de plástico" },
  { id: "industrial", name: "Mecha industrial" },
  { id: "infernal", name: "Infernal" },
] as const;

export type FinishId = (typeof FINISHES)[number]["id"];

export const DEFAULT_FINISH_ID: FinishId = "low-poly-plano";

/** Siguiente acabado en el orden de la tecla A. */
export function nextFinish(id: FinishId): FinishId {
  const index = FINISHES.findIndex((finish) => finish.id === id);
  return FINISHES[(index + 1) % FINISHES.length]?.id ?? DEFAULT_FINISH_ID;
}

/** Grupo de opciones «Acabado» de la interfaz (maqueta 05). */
export function finishGroup(page: Page): Locator {
  return page.getByRole("radiogroup", { name: "Acabado" });
}

/** Opción de un acabado, por su id. */
export function finishRadio(page: Page, id: FinishId): Locator {
  const name = FINISHES.find((finish) => finish.id === id)?.name ?? id;
  return finishGroup(page).getByRole("radio", { name, exact: true });
}

/** Comprueba que la opción marcada del grupo es la del acabado `id` (y solo ella). */
export async function expectFinishChecked(page: Page, id: FinishId): Promise<void> {
  await expect(finishRadio(page, id)).toHaveAttribute("aria-checked", "true");
  await expect(finishGroup(page).locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
}

export interface GpuMemory {
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
  /** Llamadas de dibujo del último fotograma (todas las pasadas). */
  readonly calls: number;
  /** Triángulos del último fotograma (todas las pasadas). */
  readonly triangles: number;
}

/**
 * Recursos de GPU vivos que muestra el panel de diagnóstico (`?debug=1`).
 * Espera a que la lectura se repita igual dos veces seguidas (la escena la
 * actualiza cada pocos fotogramas).
 */
export async function readGpuMemory(page: Page): Promise<GpuMemory> {
  const panel = page.getByTestId("gpu-memory");
  const read = async (): Promise<GpuMemory | null> => {
    const values = await Promise.all(
      ["geometries", "textures", "programs", "calls", "triangles"].map((name) => panel.getAttribute(`data-${name}`)),
    );
    if (values.some((v) => v === null)) return null;
    const [geometries, textures, programs, calls, triangles] = values.map(Number);
    return {
      geometries: geometries ?? NaN,
      textures: textures ?? NaN,
      programs: programs ?? NaN,
      calls: calls ?? NaN,
      triangles: triangles ?? NaN,
    };
  };
  let previous: GpuMemory | null = null;
  let latest: GpuMemory | null = null;
  await expect
    .poll(
      async () => {
        previous = latest;
        latest = await read();
        return latest !== null && previous !== null && JSON.stringify(latest) === JSON.stringify(previous);
      },
      { timeout: 30_000, intervals: [500] },
    )
    .toBe(true);
  if (!latest) throw new Error("El panel de diagnóstico no muestra la memoria de GPU");
  return latest;
}

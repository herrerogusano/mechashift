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
 * Espera a que dos muestras distintas (`data-sample`) seguidas den lo mismo:
 * la escena publica una muestra cada pocos fotogramas, y con pocos fotogramas
 * por segundo leer dos veces la misma muestra no demuestra que esté al día.
 * Con `vehicle`, solo cuentan las muestras tomadas con ese vehículo dibujado.
 */
export async function readGpuMemory(page: Page, vehicle?: string): Promise<GpuMemory> {
  const panel = page.getByTestId("gpu-memory");
  const read = async (): Promise<{ sample: string; memory: GpuMemory } | null> => {
    const names = ["sample", "vehicle", "geometries", "textures", "programs", "calls", "triangles"];
    const values = await Promise.all(names.map((name) => panel.getAttribute(`data-${name}`)));
    if (values.some((v) => v === null)) return null;
    const [sample, drawn, ...numbers] = values;
    if (vehicle !== undefined && drawn !== vehicle) return null;
    const [geometries, textures, programs, calls, triangles] = numbers.map(Number);
    return {
      sample: sample ?? "",
      memory: {
        geometries: geometries ?? NaN,
        textures: textures ?? NaN,
        programs: programs ?? NaN,
        calls: calls ?? NaN,
        triangles: triangles ?? NaN,
      },
    };
  };
  // Muestras leídas: la última y la anterior distinta.
  const seen: { sample: string; memory: GpuMemory }[] = [];
  await expect
    .poll(
      async () => {
        const next = await read();
        if (next === null) {
          seen.length = 0;
          return false;
        }
        if (seen.at(-1)?.sample === next.sample) return false;
        seen.push(next);
        const [previous, latest] = seen.slice(-2);
        return previous !== undefined && latest !== undefined && JSON.stringify(previous.memory) === JSON.stringify(latest.memory);
      },
      { timeout: 60_000, intervals: [250] },
    )
    .toBe(true);
  const result = seen.at(-1);
  if (!result) throw new Error("El panel de diagnóstico no muestra la memoria de GPU");
  return result.memory;
}

import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Controles de la interfaz (maqueta 05) y datos que la prueba duplica a
 * propósito: comprueba la interfaz, no importa la aplicación.
 */

export const ZONES = [
  { id: "body", label: "Carrocería" },
  { id: "details", label: "Detalles" },
  { id: "accent", label: "Acento" },
  { id: "lights", label: "Luces" },
] as const;

export type ZoneId = (typeof ZONES)[number]["id"];

export const ZONE_INDEX: Readonly<Record<ZoneId, number>> = { body: 0, details: 1, accent: 2, lights: 3 };

/** Botón de una zona en el dock de escritorio (abre el editor de colores). */
export function zoneButton(page: Page, label: string): Locator {
  return page.locator(".hud-zonas").getByRole("button", { name: new RegExp(`^${label}`) });
}

/**
 * Diseño de la interfaz: `compact` (móvil, barra compacta y hoja de acabado y
 * colores) o `full` (escritorio, dock de la maqueta). Espera a que se sepa.
 */
export async function layoutOf(page: Page): Promise<"compact" | "full"> {
  const scene = page.getByTestId("scene");
  await expect(scene).toHaveAttribute("data-layout", /^(compact|full)$/);
  return (await scene.getAttribute("data-layout")) === "compact" ? "compact" : "full";
}

/** Hoja de acabado y colores de la barra compacta (móvil). */
export function controlSheet(page: Page): Locator {
  return page.getByRole("dialog", { name: "Acabado y colores" });
}

/** Accesos de la barra compacta: el acabado activo y los colores. */
export function sheetChip(page: Page, section: "finish" | "colors"): Locator {
  return section === "finish"
    ? page.getByRole("button", { name: /^Acabado: / })
    : page.getByRole("button", { name: "Colores", exact: true });
}

/** Abre la hoja por una sección (con un clic: en el perfil móvil también vale, como un toque). */
export async function openControlSheet(page: Page, section: "finish" | "colors"): Promise<Locator> {
  const sheet = controlSheet(page);
  if (!(await sheet.isVisible())) await sheetChip(page, section).click();
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Editor de colores: el de escritorio o, en móvil, la hoja de acabado y colores. */
export function colorEditor(page: Page): Locator {
  return page.getByRole("dialog", { name: /^(Editar colores|Acabado y colores)$/ });
}

export function hexField(page: Page, label: string): Locator {
  return page.getByRole("textbox", { name: `Hexadecimal de ${label}` });
}

export function colorPicker(page: Page, label: string): Locator {
  return page.getByLabel(`Color de ${label}`, { exact: true });
}

/**
 * Abre el editor de colores si no está abierto: en escritorio, desde la zona
 * Carrocería; en móvil, la hoja desde el acceso «Colores».
 */
export async function openColorEditor(page: Page): Promise<Locator> {
  if ((await layoutOf(page)) === "compact") return openControlSheet(page, "colors");
  const editor = colorEditor(page);
  if (!(await editor.isVisible())) await zoneButton(page, "Carrocería").click();
  await expect(editor).toBeVisible();
  return editor;
}

/** Cierra el editor de colores (o la hoja en móvil) con su botón. */
export async function closeColorEditor(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Cerrar (colores|acabado y colores)$/ }).click();
  await expect(colorEditor(page)).toHaveCount(0);
}

/** Deja a la vista las opciones de acabado: en móvil abre la hoja; en escritorio ya lo están. */
export async function showFinishOptions(page: Page): Promise<void> {
  if ((await layoutOf(page)) === "compact") await openControlSheet(page, "finish");
}

/** Los cuatro colores de `data-colors`. */
export async function readColors(scene: Locator): Promise<string[]> {
  return ((await scene.getAttribute("data-colors")) ?? "").split(",");
}

/** Escribe un hexadecimal en el campo de una zona y lo confirma con Intro. */
export async function typeHex(page: Page, label: string, value: string): Promise<void> {
  const field = hexField(page, label);
  await field.fill(value);
  await field.press("Enter");
}

/** Colores de prueba muy distintos entre sí; se elige el más alejado del actual. */
const CONTRAST_CANDIDATES = ["#00C853", "#FFFFFF", "#7B2CFF", "#FF1744", "#00B0FF", "#FFEA00", "#000000"] as const;

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Color de prueba más alejado (distancia RGB) del color `current`. */
export function farthestColor(current: string): string {
  const [r, g, b] = rgb(current);
  let best: string = CONTRAST_CANDIDATES[0];
  let bestDistance = -1;
  for (const candidate of CONTRAST_CANDIDATES) {
    const [cr, cg, cb] = rgb(candidate);
    const distance = (cr - r) ** 2 + (cg - g) ** 2 + (cb - b) ** 2;
    if (distance > bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/** Botón de sonido. */
export function soundButton(page: Page): Locator {
  return page.getByRole("button", { name: "Sonido" });
}

/** Valor de la variable CSS `--accent` del escenario. */
export async function readAccent(scene: Locator): Promise<string> {
  return scene.evaluate((node) => getComputedStyle(node).getPropertyValue("--accent").trim().toUpperCase());
}

/** Clave en `window` del registro de Web Audio instalado con `instrumentWebAudio`. */
export const AUDIO_LOG_KEY = "__audioLog";

export interface AudioLog {
  readonly contexts: number;
  readonly states: string[];
  readonly sources: number;
  readonly started: number;
}

/**
 * Instrumenta `AudioContext` antes de cargar la página: cuenta los contextos
 * creados y las fuentes de sonido (osciladores y búferes) que se crean y se
 * programan con `start()`. Se llama antes de `page.goto`.
 */
export async function instrumentWebAudio(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    const Original = window.AudioContext;
    const log = { contexts: 0, instances: [] as AudioContext[], sources: 0, started: 0 };
    Reflect.set(window, key, log);
    const track = <T extends AudioScheduledSourceNode>(node: T): T => {
      log.sources += 1;
      const start = node.start.bind(node);
      node.start = (...args: Parameters<T["start"]>) => {
        log.started += 1;
        start(...args);
      };
      return node;
    };
    class Instrumented extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        log.contexts += 1;
        log.instances.push(this);
      }
      override createOscillator(): OscillatorNode {
        return track(super.createOscillator());
      }
      override createBufferSource(): AudioBufferSourceNode {
        return track(super.createBufferSource());
      }
    }
    window.AudioContext = Instrumented;
  }, AUDIO_LOG_KEY);
}

export async function readAudioLog(page: Page): Promise<AudioLog> {
  return page.evaluate((key) => {
    const log = Reflect.get(window, key) as {
      contexts: number;
      instances: AudioContext[];
      sources: number;
      started: number;
    };
    return {
      contexts: log.contexts,
      states: log.instances.map((context) => context.state),
      sources: log.sources,
      started: log.started,
    };
  }, AUDIO_LOG_KEY);
}

/** El documento no se desplaza en horizontal. */
export async function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth ||
      document.body.scrollWidth > document.documentElement.clientWidth,
  );
}

/** La caja del elemento cabe entera en la ventana. */
export async function expectInViewport(page: Page, locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  expect(box, "el elemento no tiene caja").not.toBeNull();
  if (!box || !viewport) return;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
}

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

/** Botón de una zona en el dock (abre el editor de colores). */
export function zoneButton(page: Page, label: string): Locator {
  return page.locator(".hud-zonas").getByRole("button", { name: new RegExp(`^${label}`) });
}

export function colorEditor(page: Page): Locator {
  return page.getByRole("dialog", { name: "Editar colores" });
}

export function hexField(page: Page, label: string): Locator {
  return page.getByRole("textbox", { name: `Hexadecimal de ${label}` });
}

export function colorPicker(page: Page, label: string): Locator {
  return page.getByLabel(`Color de ${label}`, { exact: true });
}

/** Abre el editor de colores desde la zona Carrocería si no está abierto. */
export async function openColorEditor(page: Page): Promise<Locator> {
  const editor = colorEditor(page);
  if (!(await editor.isVisible())) await zoneButton(page, "Carrocería").click();
  await expect(editor).toBeVisible();
  return editor;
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

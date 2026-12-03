import { expect, test, type Locator, type Page } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import { finishGroup, finishRadio, FINISHES } from "./utils/finishes";
import { openScene } from "./utils/transform";
import { layoutOf, showFinishOptions } from "./utils/ui";

/**
 * Selector de acabados (CA3 de la tarea 06b): se lee como «estilo visual», no
 * como paleta. Cada opción muestra a la vista su nombre corto y una miniatura
 * del estilo; el grupo tiene su título y nombre accesible; y no se parece a
 * las paletas rápidas (tiras de cuatro colores). En escritorio, en el dock; en
 * móvil, en la hoja de acabado y colores. Adjunta una captura del selector.
 */

/** Nombre corto visible de cada acabado (el de la telemetría); se duplica a propósito. */
const SHORT_NAMES: Readonly<Record<(typeof FINISHES)[number]["id"], string>> = {
  "low-poly-plano": "Low-poly",
  "metalico-pulido": "Metálico",
  comic: "Cómic",
  neon: "Neón",
  juguete: "Juguete",
  industrial: "Industrial",
  infernal: "Infernal",
};
/** Tamaño mínimo de la miniatura, en px CSS: se distingue el estilo a simple vista. */
const MIN_THUMB_WIDTH = 40;
const MIN_THUMB_HEIGHT = 26;

/** El texto de la etiqueta cabe sin recortar (sin puntos suspensivos). */
async function labelFits(label: Locator): Promise<boolean> {
  return label.evaluate((element) => element.scrollWidth <= element.clientWidth + 1);
}

async function expectStyleOptions(page: Page): Promise<void> {
  const group = finishGroup(page);
  await expect(group).toBeVisible();
  await expect(group).toHaveAccessibleName("Acabado");
  await expect(group.getByRole("radio")).toHaveCount(FINISHES.length);
  for (const { id, name } of FINISHES) {
    const option = finishRadio(page, id);
    await option.scrollIntoViewIfNeeded();
    await expect(option, name).toBeVisible();
    // Nombre corto a la vista, sin pasar el ratón, entero.
    const label = option.locator(".hud-acab-label");
    await expect(label, `${name}: nombre visible`).toBeVisible();
    await expect(label).toHaveText(SHORT_NAMES[id]);
    expect(await labelFits(label), `${name}: el nombre cabe sin recortar`).toBe(true);
    // Miniatura del estilo: un dibujo vectorial del acabado, no dos colores en diagonal.
    const thumb = option.locator(`[data-swatch="${id}"]`);
    await expect(thumb, `${name}: miniatura`).toBeVisible();
    const box = await thumb.boundingBox();
    expect(box?.width ?? 0, `${name}: ancho de la miniatura`).toBeGreaterThanOrEqual(MIN_THUMB_WIDTH);
    expect(box?.height ?? 0, `${name}: alto de la miniatura`).toBeGreaterThanOrEqual(MIN_THUMB_HEIGHT);
    expect(await thumb.locator("svg polygon, svg path").count(), `${name}: la miniatura dibuja la pieza`).toBeGreaterThanOrEqual(3);
  }
  // Las paletas rápidas no forman parte del grupo de acabados.
  await expect(group.locator("[data-palette]")).toHaveCount(0);
}

test.describe("selector de acabados como estilo visual", () => {
  test("cada acabado muestra su nombre y una miniatura del estilo, con su grupo «Acabado»; la tecla A sigue funcionando", async ({
    page,
  }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const compact = (await layoutOf(page)) === "compact";
    await showFinishOptions(page);
    await expectStyleOptions(page);

    // Título visible del grupo, separado de «Colores».
    const scope = compact ? page.getByTestId("control-sheet") : page.locator(".hud-dock");
    // Título del grupo (en móvil, dentro de la hoja «Acabado y colores», con el nombre completo al lado).
    const title = page.locator(".hud-finish .hud-dock-title");
    await expect(title).toBeVisible();
    await expect(title).toContainText("Acabado");
    await expect(scope.getByRole("heading", { name: /^Colores/ })).toBeVisible();

    const selector = page.locator(".hud-finish");
    await testInfo.attach(`selector-${testInfo.project.name}.png`, { body: await selector.screenshot(), contentType: "image/png" });

    // Elegir con un toque o clic marca la opción y cambia el acabado.
    await finishRadio(page, "neon").click();
    await expect(scene).toHaveAttribute("data-finish", "neon");
    await expect(finishRadio(page, "neon")).toHaveAttribute("aria-checked", "true");

    // axe sin violaciones serias ni críticas con el selector a la vista.
    expect(await blockingViolations(page), compact ? "hoja con el selector de acabados" : "dock con el selector de acabados").toEqual([]);

    // La tecla A pasa al siguiente acabado (con la hoja cerrada en móvil).
    if (compact) await page.keyboard.press("Escape");
    await page.keyboard.press("a");
    await expect(scene).toHaveAttribute("data-finish", "juguete");
    expect(errors).toEqual([]);
  });
});

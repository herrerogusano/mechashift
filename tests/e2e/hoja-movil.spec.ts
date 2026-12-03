import { expect, test, type Page } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import { expectFinishChecked, finishRadio } from "./utils/finishes";
import { productionDetails } from "./utils/production";
import { openScene, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import { colorPicker, controlSheet, expectInViewport, hexField, sheetChip, typeHex } from "./utils/ui";

/**
 * Hoja de acabado y colores de la barra compacta (proyecto «movil», Pixel 7,
 * CA3 de la tarea 06): se abre con un toque, cambia acabado, color y paleta, y
 * se cierra al tocar fuera, con Escape y al transformar. El foco vuelve al
 * acceso que la abrió. axe sin violaciones serias ni críticas con la hoja
 * abierta y cerrada.
 */
const SHEET_TEST_TIMEOUT = 120_000;

/** Un toque en la escena 3D, por encima de la hoja (fuera de cualquier control). */
async function tapOnScene(page: Page): Promise<void> {
  const telemetry = await page.getByTestId("telemetry").boundingBox();
  const sheet = await controlSheet(page).boundingBox();
  const viewport = page.viewportSize();
  if (!telemetry || !sheet || !viewport) throw new Error("Sin cajas para tocar la escena");
  const y = (telemetry.y + telemetry.height + sheet.y) / 2;
  expect(y, "hay escena a la vista entre la telemetría y la hoja").toBeLessThan(sheet.y - 10);
  await page.touchscreen.tap(viewport.width / 2, y);
}

test.describe("hoja de acabado y colores en móvil", () => {
  test.describe.configure({ timeout: SHEET_TEST_TIMEOUT });

  test("abrir, cambiar acabado, color y paleta, y cerrar al tocar fuera con el foco de vuelta al acceso", productionDetails(), async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    expect(await blockingViolations(page), "hoja cerrada").toEqual([]);

    // Se abre con un toque en «Colores»: el foco va al selector de la carrocería.
    const colorsChip = sheetChip(page, "colors");
    await expect(colorsChip).toHaveAttribute("aria-expanded", "false");
    await colorsChip.tap();
    const sheet = controlSheet(page);
    await expect(sheet).toBeVisible();
    await expectInViewport(page, sheet);
    await expect(colorsChip).toHaveAttribute("aria-expanded", "true");
    await expect(colorsChip).toHaveAttribute("aria-controls", (await sheet.getAttribute("id")) ?? "");
    await expect(colorPicker(page, "Carrocería")).toBeFocused();
    expect(await blockingViolations(page), "hoja abierta").toEqual([]);

    // Acabado, color (hexadecimal en minúsculas) y paleta, sin cerrar la hoja.
    await finishRadio(page, "juguete").tap();
    await waitForFinish(scene, "juguete");
    await expectFinishChecked(page, "juguete");
    await expect(sheet.getByText("Juguete de plástico")).toBeVisible();
    await typeHex(page, "Detalles", "#0a7b3c");
    await expect(scene).toHaveAttribute("data-colors", /^#[0-9A-F]{6},#0A7B3C,#[0-9A-F]{6},#[0-9A-F]{6}$/);
    await page.getByRole("button", { name: "Paleta Lava" }).tap();
    await expect(scene).toHaveAttribute("data-colors", "#2A1D18,#141012,#FF6A1A,#FF3A0A");
    await expect(hexField(page, "Acento")).toHaveValue("#FF6A1A");
    await expect(sheet).toBeVisible();
    expect(await blockingViolations(page), "hoja abierta tras los cambios").toEqual([]);

    // Un toque en la escena la cierra y el foco vuelve a «Colores».
    await tapOnScene(page);
    await expect(sheet).toHaveCount(0);
    await expect(colorsChip).toBeFocused();
    await expect(colorsChip).toHaveAttribute("aria-expanded", "false");
    // El acceso del acabado muestra el activo; los colores se mantienen.
    await expect(sheetChip(page, "finish")).toHaveAccessibleName("Acabado: Juguete de plástico");
    await expect(scene).toHaveAttribute("data-colors", "#2A1D18,#141012,#FF6A1A,#FF3A0A");
    expect(await blockingViolations(page), "hoja cerrada tras los cambios").toEqual([]);
    expect(errors).toEqual([]);
  });

  test("Escape la cierra con el foco de vuelta al acceso, y Transformar la cierra y transforma", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const sheet = controlSheet(page);

    // Desde el acabado: el foco va a la opción marcada; Escape cierra y vuelve al acceso.
    const finishChip = sheetChip(page, "finish");
    await finishChip.tap();
    await expect(sheet).toBeVisible();
    await expect(finishRadio(page, "low-poly-plano")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(finishChip).toBeFocused();

    // Tocar el mismo acceso con la hoja abierta la cierra; el otro acceso pasa el foco a su sección.
    await finishChip.tap();
    await expect(sheet).toBeVisible();
    await sheetChip(page, "colors").tap();
    await expect(sheet).toBeVisible();
    await expect(colorPicker(page, "Carrocería")).toBeFocused();
    await sheetChip(page, "colors").tap();
    await expect(sheet).toHaveCount(0);
    await expect(sheetChip(page, "colors")).toBeFocused();

    // Con la hoja abierta, Transformar (a la vista, debajo de la hoja) la cierra y transforma.
    await finishChip.tap();
    await expect(sheet).toBeVisible();
    const transform = page.getByRole("button", { name: "Transformar" });
    await expectInViewport(page, transform);
    await transform.tap();
    await expect(sheet).toHaveCount(0);
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(page.getByRole("button", { name: "Volver" })).toBeFocused();

    // Abierta como robot, Volver también la cierra.
    await sheetChip(page, "colors").tap();
    await expect(sheet).toBeVisible();
    await page.getByRole("button", { name: "Volver" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(errors).toEqual([]);
  });
});

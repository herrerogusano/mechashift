import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { expectFinishChecked, finishRadio } from "./utils/finishes";
import { openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import {
  controlSheet,
  expectInViewport,
  hasHorizontalScroll,
  hexField,
  layoutOf,
  sheetChip,
  soundButton,
} from "./utils/ui";

/**
 * Interfaz en el perfil de móvil emulado (proyecto «movil», Pixel 7 con
 * pantalla táctil): barra compacta con los controles esenciales, sin
 * desplazamiento horizontal, manejable con toques y con la transformación
 * completa.
 */
const MOBILE_UI_TIMEOUT = 120_000;
/**
 * Alto máximo de la barra inferior (vehículo y barra compacta) como fracción de
 * la ventana: antes de la barra compacta ocupaba el 42 % del Pixel 7 (dock con
 * acabados y colores a la vista); ahora, unos 138 px de 839 (16 %).
 */
const MAX_BOTTOM_BAR_FRACTION = 0.2;

test.describe("interfaz en móvil", () => {
  test.describe.configure({ timeout: MOBILE_UI_TIMEOUT });

  test("barra compacta sin desplazamiento horizontal, con los controles esenciales a la vista y manejables con toques", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    expect(await layoutOf(page)).toBe("compact");
    expect(await hasHorizontalScroll(page)).toBe(false);

    // Barra compacta: Transformar, el acabado activo y el acceso a colores (y Guardar); los
    // acabados, colores y paletas no están a la vista hasta abrir la hoja.
    const transform = page.getByRole("button", { name: "Transformar" });
    for (const control of [
      transform,
      soundButton(page),
      sheetChip(page, "finish"),
      sheetChip(page, "colors"),
      page.getByRole("button", { name: "Guardar en el hangar" }),
      page.getByRole("radio", { name: "Coche" }),
      page.getByTestId("telemetry"),
    ]) {
      await expect(control).toBeVisible();
      await expectInViewport(page, control);
    }
    await expect(sheetChip(page, "finish")).toHaveAccessibleName("Acabado: Low-poly plano");
    await expect(page.getByRole("radiogroup", { name: "Acabado" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Paleta / })).toHaveCount(0);
    const bar = await page.getByTestId("bottom-bar").boundingBox();
    const viewport = page.viewportSize();
    expect(bar).not.toBeNull();
    if (bar && viewport) {
      test.info().annotations.push({ type: "alto de la barra inferior (px · fracción)", description: `${bar.height} · ${(bar.height / viewport.height).toFixed(3)}` });
      expect(bar.height / viewport.height).toBeLessThan(MAX_BOTTOM_BAR_FRACTION);
    }

    // Acabado por toque, desde la hoja.
    await sheetChip(page, "finish").tap();
    const sheet = controlSheet(page);
    await expect(sheet).toBeVisible();
    await expectInViewport(page, sheet);
    await finishRadio(page, "comic").tap();
    await waitForFinish(scene, "comic");
    await expectFinishChecked(page, "comic");
    await expect(sheetChip(page, "finish")).toHaveAccessibleName("Acabado: Cel-shading de cómic");

    // Colores en la misma hoja: una paleta.
    await page.getByRole("button", { name: "Paleta Polar" }).tap();
    await expect(scene).toHaveAttribute("data-colors", "#EEF3F7,#7D8A96,#2B6CFF,#7AD7FF");
    await expect(hexField(page, "Carrocería")).toHaveValue("#EEF3F7");
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.getByRole("button", { name: "Cerrar acabado y colores" }).tap();
    await expect(sheet).toHaveCount(0);

    // Sonido por toque.
    await soundButton(page).tap();
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "true");

    // Transformación completa con toques.
    await recordStateTransitions(scene);
    await transform.tap();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(page.getByTestId("telemetry-state")).toHaveText("Robot");
    await page.getByRole("button", { name: "Volver" }).tap();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
    await expect(page.getByTestId("telemetry-count")).toHaveText("1");
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(errors).toEqual([]);
  });
});

import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { expectFinishChecked, finishRadio } from "./utils/finishes";
import { openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import {
  colorEditor,
  expectInViewport,
  hasHorizontalScroll,
  hexField,
  soundButton,
  zoneButton,
} from "./utils/ui";

/**
 * Interfaz en el perfil de móvil emulado (proyecto «movil», Pixel 7 con
 * pantalla táctil): sin desplazamiento horizontal, controles principales a la
 * vista y manejables con toques, y transformación completa.
 */
const MOBILE_UI_TIMEOUT = 120_000;

test.describe("interfaz en móvil", () => {
  test.describe.configure({ timeout: MOBILE_UI_TIMEOUT });

  test("sin desplazamiento horizontal, con los controles principales a la vista y manejables con toques", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    expect(await hasHorizontalScroll(page)).toBe(false);

    const transform = page.getByRole("button", { name: "Transformar" });
    for (const control of [
      transform,
      soundButton(page),
      finishRadio(page, "low-poly-plano"),
      finishRadio(page, "infernal"),
      zoneButton(page, "Carrocería"),
      zoneButton(page, "Luces"),
      page.getByRole("radio", { name: "Coche" }),
      page.getByTestId("telemetry"),
    ]) {
      await expect(control).toBeVisible();
      await expectInViewport(page, control);
    }

    // Acabado por toque.
    await finishRadio(page, "comic").tap();
    await waitForFinish(scene, "comic");
    await expectFinishChecked(page, "comic");

    // Sonido por toque.
    await soundButton(page).tap();
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "true");

    // Colores: el editor se abre con un toque, cabe en la pantalla y aplica una paleta.
    await zoneButton(page, "Carrocería").tap();
    const editor = colorEditor(page);
    await expect(editor).toBeVisible();
    await expectInViewport(page, editor);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await page.getByRole("button", { name: "Paleta Polar" }).tap();
    await expect(scene).toHaveAttribute("data-colors", "#EEF3F7,#7D8A96,#2B6CFF,#7AD7FF");
    await expect(hexField(page, "Carrocería")).toHaveValue("#EEF3F7");
    await page.getByRole("button", { name: "Cerrar colores" }).tap();
    await expect(editor).toHaveCount(0);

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

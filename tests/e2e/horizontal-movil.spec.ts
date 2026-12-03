import { devices, expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import {
  openScene,
  readStateTransitions,
  recordStateTransitions,
  statesOnly,
  STATE_TIMEOUT,
} from "./utils/transform";
import { controlSheet, expectInViewport, hasHorizontalScroll, layoutOf, sheetChip, soundButton } from "./utils/ui";
import { readRigBounds } from "./utils/vehicles";

/**
 * Teléfono en horizontal (proyecto «movil» con la ventana del Pixel 7 apaisado,
 * 863 × 360; CA4 de la tarea 06): sin desplazamiento horizontal, controles a
 * la vista, la hoja cabe en la pantalla, el vehículo se ve entero por encima de
 * la barra y la transformación se completa.
 */
const LANDSCAPE_TEST_TIMEOUT = 120_000;
/** Margen mínimo (fracción del lienzo) entre el rig y los bordes de la zona visible. */
const MIN_MARGIN = 0.005;

test.describe("móvil en horizontal", () => {
  test.describe.configure({ timeout: LANDSCAPE_TEST_TIMEOUT });
  test.use({ viewport: devices["Pixel 7 landscape"].viewport });

  test("sin desplazamiento horizontal, con Transformar a la vista, el camión entero y la transformación completa", async ({
    page,
  }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?vehicle=truck&debug=1", { stableFrames: false });
    expect(await layoutOf(page)).toBe("compact");
    await expect(scene).toHaveAttribute("data-quality", "low");
    expect(await hasHorizontalScroll(page)).toBe(false);

    const transform = page.getByRole("button", { name: "Transformar" });
    for (const control of [
      transform,
      soundButton(page),
      sheetChip(page, "finish"),
      sheetChip(page, "colors"),
      page.getByRole("radio", { name: "Caza" }),
      page.getByTestId("telemetry"),
    ]) {
      await expect(control).toBeVisible();
      await expectInViewport(page, control);
    }

    // El camión en pose de vehículo, entero entre la cabecera y la barra.
    const viewport = page.viewportSize();
    const bar = await page.getByTestId("bottom-bar").boundingBox();
    const telemetry = await page.getByTestId("telemetry").boundingBox();
    if (!viewport || !bar || !telemetry) throw new Error("Sin cajas de la barra o de la telemetría");
    const zone = { top: (telemetry.y + telemetry.height) / viewport.height, bottom: bar.y / viewport.height };
    const bounds = await readRigBounds(page, "0.000");
    testInfo.annotations.push({
      type: "camión en horizontal (arriba · abajo · izquierda · derecha) · zona",
      description: `${bounds.top} · ${bounds.bottom} · ${bounds.left} · ${bounds.right} · ${zone.top.toFixed(3)}–${zone.bottom.toFixed(3)}`,
    });
    expect(bounds.top).toBeGreaterThan(zone.top + MIN_MARGIN);
    expect(bounds.bottom).toBeLessThan(zone.bottom - MIN_MARGIN);
    expect(bounds.left).toBeGreaterThan(MIN_MARGIN);
    expect(bounds.right).toBeLessThan(1 - MIN_MARGIN);

    // La hoja cabe en la pantalla (se desplaza por dentro) y no deja desplazamiento horizontal.
    await sheetChip(page, "colors").tap();
    const sheet = controlSheet(page);
    await expect(sheet).toBeVisible();
    await expectInViewport(page, sheet);
    await page.getByRole("button", { name: "Paleta Bosque" }).scrollIntoViewIfNeeded();
    await page.getByRole("button", { name: "Paleta Bosque" }).tap();
    await expect(scene).toHaveAttribute("data-colors", "#2F6B3F,#1D2A22,#D9B36A,#C6FF7A");
    expect(await hasHorizontalScroll(page)).toBe(false);

    // Transformar cierra la hoja; la transformación se completa y vuelve.
    await recordStateTransitions(scene);
    await transform.tap();
    await expect(sheet).toHaveCount(0);
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await page.getByRole("button", { name: "Volver" }).tap();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
    expect(await hasHorizontalScroll(page)).toBe(false);
    expect(errors).toEqual([]);
  });
});

import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { waitForAnimationFrames } from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import { openScene } from "./utils/transform";
import { layoutOf } from "./utils/ui";
import { readRigBounds } from "./utils/vehicles";

/**
 * La lente de móvil no deforma la imagen (proyecto «movil», corrección 1 de la
 * revisión 06-r1): la proporción ancho/alto en píxeles de la caja del rig con
 * lente es la de la misma escena sin lente (`?debug=1&lens=0`), en vertical,
 * en horizontal y tras redimensionar la ventana (barra del navegador). La
 * lente solo acerca o aleja y desplaza la imagen; si cambiara el aspect de la
 * cámara, las ruedas saldrían ovaladas y los robots estrechos.
 */
const ASPECT_TEST_TIMEOUT = 120_000;
/** Diferencia relativa máxima entre la proporción con lente y sin ella. */
const MAX_ASPECT_DEVIATION = 0.02;
/** Fotogramas que se dejan pasar tras redimensionar antes de leer el encuadre. */
const FRAMES_AFTER_RESIZE = 10;

const PORTRAIT = { width: 412, height: 839 };
const LANDSCAPE = { width: 863, height: 360 };
/** Pixel 7 con la barra del navegador visible: 60 px menos de alto. */
const PORTRAIT_WITH_BAR = { width: 412, height: 779 };

/** Proporción ancho/alto en píxeles de la caja del rig en pose de vehículo. */
async function rigPixelAspect(page: Page): Promise<number> {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Sin ventana");
  const b = await readRigBounds(page, "0.000");
  return ((b.right - b.left) * viewport.width) / ((b.bottom - b.top) * viewport.height);
}

async function aspectOf(page: Page, vehicle: string, lens: boolean): Promise<number> {
  const scene = await openScene(page, `/?vehicle=${vehicle}&debug=1${lens ? "" : "&lens=0"}`, { stableFrames: false });
  await expect(scene).toHaveAttribute("data-vehicle", vehicle);
  expect(await layoutOf(page)).toBe("compact");
  return rigPixelAspect(page);
}

function expectSameAspect(withLens: number, withoutLens: number, label: string, testInfo: TestInfo): void {
  testInfo.annotations.push({
    type: `${label}: proporción con lente · sin lente`,
    description: `${withLens.toFixed(4)} · ${withoutLens.toFixed(4)}`,
  });
  expect(Math.abs(withLens / withoutLens - 1), `${label}: la lente no deforma`).toBeLessThan(MAX_ASPECT_DEVIATION);
}

test.describe("proporción de la imagen con la lente de móvil", () => {
  test.describe.configure({ timeout: ASPECT_TEST_TIMEOUT });

  for (const [name, viewport, vehicle] of [
    ["vertical · coche", PORTRAIT, "car"],
    ["vertical · camión", PORTRAIT, "truck"],
    ["horizontal · coche", LANDSCAPE, "car"],
  ] as const) {
    test(`${name}: la misma proporción con lente que sin ella`, async ({ page }, testInfo) => {
      const errors = collectBrowserErrors(page);
      await page.setViewportSize(viewport);
      const withLens = await aspectOf(page, vehicle, true);
      const withoutLens = await aspectOf(page, vehicle, false);
      expectSameAspect(withLens, withoutLens, name, testInfo);
      expect(errors).toEqual([]);
    });
  }

  test("tras redimensionar (aparece la barra del navegador): la misma proporción con lente que sin ella", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    await page.setViewportSize(PORTRAIT);
    await aspectOf(page, "car", true);
    await page.setViewportSize(PORTRAIT_WITH_BAR);
    await expect
      .poll(() => page.locator("canvas").first().evaluate((node) => node.getBoundingClientRect().height))
      .toBe(PORTRAIT_WITH_BAR.height);
    await waitForAnimationFrames(page, FRAMES_AFTER_RESIZE);
    const resized = await rigPixelAspect(page);
    const reference = await aspectOf(page, "car", false);
    expectSameAspect(resized, reference, "redimensionado", testInfo);
    expect(errors).toEqual([]);
  });
});

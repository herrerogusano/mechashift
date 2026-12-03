import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { openScene, STATE_TIMEOUT } from "./utils/transform";
import { layoutOf } from "./utils/ui";
import { readRigFrame, vehicle, VEHICLES, type ScreenPoint } from "./utils/vehicles";

/**
 * Centrado en móvil (proyecto «movil», CA7 de la tarea 06b): con la vista por
 * defecto (el diagnóstico deja la cámara quieta), el centro de la plataforma,
 * que es el punto de la órbita, queda en el centro horizontal de la zona libre,
 * como vehículo y como robot, en el Pixel 7 y en un teléfono de 393 × 852 (el
 * tamaño en puntos del iPhone del responsable del proyecto).
 *
 * El punto lo publica el panel de diagnóstico (`data-platform-x`), proyectado
 * con la cámara y la lente reales en la misma muestra que la caja del rig. La
 * zona libre se mide en la página: la barra inferior ocupa su ancho, con el
 * mismo margen a los dos lados.
 */
const CENTERING_TEST_TIMEOUT = 120_000;
/**
 * Desviación máxima del centro de la plataforma respecto al centro de la zona
 * libre, como fracción del ancho del lienzo: 0,005 son 2 px en 393 de ancho.
 * La aplicación publica el punto con tres decimales. Con el centrado de la caja
 * del rig de la tarea 06 (`shiftX`), la desviación era de varias centésimas.
 */
const PLATFORM_CENTER_TOLERANCE = 0.005;

/** Centro horizontal de la zona libre (la barra inferior), en fracciones del ancho del lienzo. */
async function freeZoneCenterX(page: Page): Promise<number> {
  const canvas = await page.locator("canvas").first().boundingBox();
  const bar = await page.getByTestId("bottom-bar").boundingBox();
  if (!canvas || !bar) throw new Error("Sin cajas del lienzo o de la barra inferior");
  return (bar.x + bar.width / 2 - canvas.x) / canvas.width;
}

function expectCentered(platform: ScreenPoint, center: number, label: string, testInfo: TestInfo): void {
  const deviation = platform.x - center;
  testInfo.annotations.push({
    type: `${label}: plataforma (x · y) · centro de la zona libre · desviación`,
    description: `${platform.x.toFixed(3)} · ${platform.y.toFixed(3)} · ${center.toFixed(3)} · ${deviation.toFixed(3)}`,
  });
  expect(Math.abs(deviation), `${label}: centro de la plataforma en el centro horizontal de la zona libre`).toBeLessThanOrEqual(
    PLATFORM_CENTER_TOLERANCE,
  );
  // La plataforma queda dentro del lienzo, por debajo de la mitad (el rig se apoya en ella).
  expect(platform.y, `${label}: plataforma dentro del lienzo`).toBeGreaterThan(0);
  expect(platform.y, `${label}: plataforma dentro del lienzo`).toBeLessThan(1);
}

for (const screen of [
  { name: "Pixel 7", viewport: undefined },
  { name: "393 × 852", viewport: { width: 393, height: 852 } },
] as const) {
  test.describe(`centrado en móvil · ${screen.name}`, () => {
    test.describe.configure({ timeout: CENTERING_TEST_TIMEOUT });
    if (screen.viewport) test.use({ viewport: screen.viewport });

    for (const { id } of VEHICLES) {
      test(`${vehicle(id).name.toLowerCase()}: la plataforma queda en el centro horizontal de la zona libre`, async ({ page }, testInfo) => {
        const errors = collectBrowserErrors(page);
        const scene = await openScene(page, `/?vehicle=${id}&debug=1`, { stableFrames: false });
        await expect(scene).toHaveAttribute("data-vehicle", id);
        expect(await layoutOf(page)).toBe("compact");
        const center = await freeZoneCenterX(page);
        // La zona libre es simétrica: su centro es el del lienzo.
        expect(Math.abs(center - 0.5)).toBeLessThanOrEqual(PLATFORM_CENTER_TOLERANCE);

        expectCentered((await readRigFrame(page, "0.000")).platform, center, "vehículo", testInfo);

        await page.getByRole("button", { name: "Transformar" }).tap();
        await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
        expectCentered((await readRigFrame(page, "1.000")).platform, center, "robot", testInfo);
        expect(errors).toEqual([]);
      });
    }
  });
}

import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { openScene, STATE_TIMEOUT } from "./utils/transform";
import { layoutOf } from "./utils/ui";
import { readRigBounds, vehicle, VEHICLES, type ScreenBounds } from "./utils/vehicles";

/**
 * Encuadre en móvil (proyecto «movil», CA2 de la tarea 06): con la hoja
 * cerrada y la vista por defecto (decisión del responsable: cámara inicial
 * sin girar, que el diagnóstico deja quieta), el vehículo en pose de vehículo
 * y el robot con la cámara épica final caben en la zona visible, entre la telemetría y la barra inferior, en
 * el Pixel 7 y en un teléfono pequeño de 360 × 740. Se mide con la caja del rig
 * proyectada que publica el panel de diagnóstico (muestras frescas,
 * `readRigBounds`), no con píxeles.
 */
const FRAMING_TEST_TIMEOUT = 120_000;
/**
 * Margen mínimo, como fracción del alto del lienzo, entre la caja del rig y el
 * borde inferior de la telemetría o el superior de la barra. La aplicación deja
 * 8 px (0,0095 del Pixel 7 y 0,011 del de 360 × 740).
 */
const MIN_VERTICAL_MARGIN = 0.005;
/** Margen lateral mínimo como fracción del ancho (la aplicación deja 10 px: 0,024 y 0,028). */
const MIN_SIDE_MARGIN = 0.01;

/** Zona visible del lienzo en fracciones de su alto: entre la telemetría y la barra inferior. */
async function visibleZone(page: Page): Promise<{ top: number; bottom: number }> {
  const viewport = page.viewportSize();
  const telemetry = await page.getByTestId("telemetry").boundingBox();
  const bar = await page.getByTestId("bottom-bar").boundingBox();
  if (!viewport || !telemetry || !bar) throw new Error("Sin cajas de la telemetría o de la barra");
  return { top: (telemetry.y + telemetry.height) / viewport.height, bottom: bar.y / viewport.height };
}

function expectInsideZone(bounds: ScreenBounds, zone: { top: number; bottom: number }, label: string, testInfo: TestInfo): void {
  const f = (v: number) => v.toFixed(3);
  testInfo.annotations.push({
    type: `${label}: rig (arriba · abajo · izquierda · derecha) · zona (arriba · abajo)`,
    description: `${f(bounds.top)} · ${f(bounds.bottom)} · ${f(bounds.left)} · ${f(bounds.right)} · ${f(zone.top)} · ${f(zone.bottom)}`,
  });
  expect(bounds.top, `${label}: por debajo de la telemetría`).toBeGreaterThan(zone.top + MIN_VERTICAL_MARGIN);
  expect(bounds.bottom, `${label}: por encima de la barra`).toBeLessThan(zone.bottom - MIN_VERTICAL_MARGIN);
  expect(bounds.left, `${label}: sin cortar por la izquierda`).toBeGreaterThan(MIN_SIDE_MARGIN);
  expect(bounds.right, `${label}: sin cortar por la derecha`).toBeLessThan(1 - MIN_SIDE_MARGIN);
  expect(bounds.bottom).toBeGreaterThan(bounds.top);
}

for (const screen of [
  { name: "Pixel 7", viewport: undefined },
  { name: "360 × 740", viewport: { width: 360, height: 740 } },
] as const) {
  test.describe(`encuadre en móvil · ${screen.name}`, () => {
    test.describe.configure({ timeout: FRAMING_TEST_TIMEOUT });
    if (screen.viewport) test.use({ viewport: screen.viewport });

    for (const { id } of VEHICLES) {
      test(`${vehicle(id).name.toLowerCase()}: vehículo y robot caben entre la telemetría y la barra`, async ({ page }, testInfo) => {
        const errors = collectBrowserErrors(page);
        const scene = await openScene(page, `/?vehicle=${id}&debug=1`, { stableFrames: false });
        await expect(scene).toHaveAttribute("data-vehicle", id);
        expect(await layoutOf(page)).toBe("compact");
        const zone = await visibleZone(page);

        expectInsideZone(await readRigBounds(page, "0.000"), zone, "vehículo", testInfo);

        await page.getByRole("button", { name: "Transformar" }).tap();
        await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
        expectInsideZone(await readRigBounds(page, "1.000"), zone, "robot", testInfo);
        expect(errors).toEqual([]);
      });
    }
  });
}

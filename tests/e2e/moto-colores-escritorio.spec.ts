import { expect, test, type Locator, type Page } from "@playwright/test";

import { waitForAnimationFrames } from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import { FINISHES } from "./utils/finishes";
import { checkCanvasResolution, FULL_SIZE_FINISH, sizeDetails } from "./utils/resolution";
import { diffRatio, type RgbaImage } from "./utils/pixels";
import { captureWhenSettled, openScene, SLOW_SETTLE_TIMEOUT } from "./utils/transform";
import { farthestColor, openColorEditor, readColors, typeHex, ZONE_INDEX, ZONES, type ZoneId } from "./utils/ui";

/**
 * Colores por zona de la moto en los siete acabados (proyecto «escritorio»),
 * con el mismo criterio que el coche (`colores-escritorio.spec.ts`): cada una
 * de las cuatro zonas cambia `data-colors` y la imagen del lienzo como
 * vehículo, y la zona Luces también como robot (ojos y faro del pecho).
 *
 * Una prueba por acabado, con todas sus zonas en la misma página. Con
 * `?debug=1` la cámara, el robot y el entorno están quietos, así que la imagen
 * solo cambia por el color.
 */
const COLOR_TEST_TIMEOUT = 240_000;
/**
 * Cambio mínimo al cambiar el color de una zona: el del coche, unos 30 píxeles
 * de la captura de 256 px de ancho. La zona con menos superficie es Luces en la
 * moto (faro y piloto).
 * Medido con el lienzo a 640 × 360 (todos los acabados salvo el low-poly): Luces
 * 0,0016–0,56; a tamaño real (low-poly), 0,0014. Mismo umbral.
 */
const MIN_ZONE_DIFF_RATIO = 0.0008;
/** Diferencia máxima entre dos capturas quietas seguidas sin cambiar nada (control de ruido). */
const MAX_NOISE_DIFF_RATIO = 0.0002;
/** Fotogramas que se dejan pasar tras fijar el deslizador antes de capturar. */
const FRAMES_AFTER_SEEK = 3;

function settled(page: Page, scene: Locator): Promise<RgbaImage> {
  return captureWhenSettled(page, scene, SLOW_SETTLE_TIMEOUT);
}

/** Cambia una zona a un color muy distinto del actual y devuelve el cambio medido en el lienzo. */
async function changeZone(page: Page, scene: Locator, zone: ZoneId, label: string, before: RgbaImage) {
  const index = ZONE_INDEX[zone];
  const colors = await readColors(scene);
  const next = farthestColor(colors[index] ?? "#000000");
  await typeHex(page, label, next);
  const expected = [...colors];
  expected[index] = next;
  await expect(scene).toHaveAttribute("data-colors", expected.join(","));
  const after = await settled(page, scene);
  return { after, change: diffRatio(before, after), color: next };
}

test.describe("colores por zona de la moto en los siete acabados", () => {
  test.describe.configure({ timeout: COLOR_TEST_TIMEOUT });

  for (const finish of FINISHES) {
    test(`moto · ${finish.name}: cada zona cambia data-colors y el lienzo (vehículo) y Luces también como robot`, sizeDetails(finish.id === FULL_SIZE_FINISH), async ({
      page,
    }, testInfo) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, `/?vehicle=bike&finish=${finish.id}&debug=1`, { stableFrames: false });
      await checkCanvasResolution(page, scene, testInfo);
      await expect(scene).toHaveAttribute("data-vehicle", "bike");
      await openColorEditor(page);
      let previous = await settled(page, scene);

      // Control: sin cambiar nada, dos capturas quietas apenas difieren (el umbral no es ruido).
      await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
      const noise = diffRatio(previous, await settled(page, scene));
      test.info().annotations.push({ type: "control sin cambios: diffRatio", description: noise.toFixed(4) });
      expect(noise).toBeLessThanOrEqual(MAX_NOISE_DIFF_RATIO);

      for (const zone of ZONES) {
        const { after, change, color } = await changeZone(page, scene, zone.id, zone.label, previous);
        test.info().annotations.push({ type: `vehículo · ${zone.label} → ${color}: diffRatio`, description: change.toFixed(4) });
        expect(change, `${finish.id} · ${zone.label}`).toBeGreaterThan(MIN_ZONE_DIFF_RATIO);
        previous = after;
      }

      // Robot (pose fijada con el deslizador de diagnóstico): la zona Luces tiñe los ojos y el faro del pecho.
      await page.getByRole("slider", { name: "Progreso de la transformación" }).fill("1");
      await expect(scene).toHaveAttribute("data-transform-state", "robot");
      await waitForAnimationFrames(page, FRAMES_AFTER_SEEK);
      const robot = await settled(page, scene);
      const { change, color } = await changeZone(page, scene, "lights", "Luces", robot);
      test.info().annotations.push({ type: `robot · Luces → ${color}: diffRatio`, description: change.toFixed(4) });
      expect(change, `${finish.id} · robot · Luces`).toBeGreaterThan(MIN_ZONE_DIFF_RATIO);
      expect(errors).toEqual([]);
    });
  }
});

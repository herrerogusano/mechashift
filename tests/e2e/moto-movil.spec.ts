import { expect, test, type Page } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { FINISHES } from "./utils/finishes";
import { annotateCycle, openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT } from "./utils/transform";

/**
 * La moto en el perfil de móvil emulado (proyecto «movil», Pixel 7): se
 * transforma y vuelve con toques, con la calidad reducida, en el acabado más
 * ligero, el del contorno y el de fuego y resplandor; y el robot termina
 * entero dentro del lienzo por arriba (caja del rig proyectada con la cámara
 * final, que publica el panel de diagnóstico).
 */
const MOBILE_FINISH_IDS = ["low-poly-plano", "comic", "infernal"] as const;
const MOBILE_TEST_TIMEOUT = 150_000;
/**
 * Margen mínimo entre el punto más alto del robot y el borde superior del
 * lienzo, como fracción de su altura. 0 sería tocar el borde; con la cámara
 * final del ritmo épico el robot queda hacia 0,23 (medido en Windows).
 */
const MIN_TOP_MARGIN = 0.02;

interface Bounds {
  readonly top: number;
  readonly bottom: number;
}

/** Caja del rig en pantalla: espera a que se repita igual dos veces seguidas. */
async function readRigBounds(page: Page): Promise<Bounds> {
  const element = page.getByTestId("rig-bounds");
  let previous = "";
  let latest = "";
  await expect
    .poll(
      async () => {
        previous = latest;
        latest = `${await element.getAttribute("data-top")},${await element.getAttribute("data-bottom")}`;
        return latest === previous && !latest.includes("null");
      },
      { timeout: 30_000, intervals: [500] },
    )
    .toBe(true);
  const [top, bottom] = latest.split(",").map(Number);
  return { top: top ?? NaN, bottom: bottom ?? NaN };
}

test.describe("moto en móvil", () => {
  test.describe.configure({ timeout: MOBILE_TEST_TIMEOUT });

  for (const id of MOBILE_FINISH_IDS) {
    const name = FINISHES.find((finish) => finish.id === id)?.name ?? id;
    test(`moto · ${name}: transforma y vuelve con toques y el robot no queda cortado por arriba`, async ({ page }) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, `/?vehicle=bike&finish=${id}&debug=1`, { stableFrames: false });
      await expect(scene).toHaveAttribute("data-vehicle", "bike");
      await expect(scene).toHaveAttribute("data-finish", id);
      await expect(scene).toHaveAttribute("data-quality", "low");

      await recordStateTransitions(scene);
      await page.getByRole("button", { name: "Transformar" }).tap();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });

      const bounds = await readRigBounds(page);
      test.info().annotations.push({ type: "robot en pantalla (arriba · abajo)", description: `${bounds.top} · ${bounds.bottom}` });
      expect(bounds.top).toBeGreaterThan(MIN_TOP_MARGIN);
      expect(bounds.bottom).toBeGreaterThan(bounds.top);

      await page.getByRole("button", { name: "Volver" }).tap();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
      expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
      await annotateCycle(page, test.info());
      await expect(scene).toHaveAttribute("data-vehicle", "bike");
      expect(errors).toEqual([]);
    });
  }
});

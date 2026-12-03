import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { DEFAULT_FINISH_ID, FINISHES } from "./utils/finishes";
import { productionDetails } from "./utils/production";
import { annotateCycle, openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT } from "./utils/transform";
import { readRigBounds } from "./utils/vehicles";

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


test.describe("moto en móvil", () => {
  test.describe.configure({ timeout: MOBILE_TEST_TIMEOUT });

  for (const id of MOBILE_FINISH_IDS) {
    const name = FINISHES.find((finish) => finish.id === id)?.name ?? id;
    // Con el acabado por defecto, también en el subconjunto de producción.
    test(`moto · ${name}: transforma y vuelve con toques y el robot no queda cortado por arriba`, id === DEFAULT_FINISH_ID ? productionDetails() : {}, async ({ page }) => {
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

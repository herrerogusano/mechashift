import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { FINISHES } from "./utils/finishes";
import { annotateCycle, openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT } from "./utils/transform";

/**
 * Acabados en el perfil de móvil emulado (proyecto «movil»): el más ligero, el
 * del contorno de tinta y el de fuego y resplandor, con la calidad reducida.
 */
const MOBILE_FINISH_IDS = ["low-poly-plano", "comic", "infernal"] as const;
const MOBILE_TEST_TIMEOUT = 120_000;
/** Duración nominal de vehículo a robot (ritmo épico), en ms. */
const FORWARD_DURATION_MS = 3_600;
/** Margen para la entrega del toque y el registro del cambio de estado, en ms. */
const INPUT_SLACK_MS = 1_000;

test.describe("acabados en móvil", () => {
  test.describe.configure({ timeout: MOBILE_TEST_TIMEOUT });

  for (const id of MOBILE_FINISH_IDS) {
    const name = FINISHES.find((finish) => finish.id === id)?.name ?? id;
    test(`${name}: transforma y vuelve con la calidad reducida, sin errores`, async ({ page }) => {
      const errors = collectBrowserErrors(page);
      // Sin medir duraciones: no hace falta esperar a un bucle sin parones.
      const scene = await openScene(page, `/?finish=${id}`, { stableFrames: false });
      await expect(scene).toHaveAttribute("data-finish", id);
      await expect(scene).toHaveAttribute("data-quality", "low");

      await recordStateTransitions(scene);
      await page.getByRole("button", { name: "Transformar" }).tap();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      await page.getByRole("button", { name: "Volver" }).tap();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
      expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
      // Tiempo real: la ida no baja de 3,6 s ni se estira más allá de un hueco entre fotogramas.
      const { forwardMs, frames } = await annotateCycle(page, test.info());
      expect(forwardMs).toBeGreaterThanOrEqual(FORWARD_DURATION_MS);
      expect(forwardMs).toBeLessThanOrEqual(FORWARD_DURATION_MS + frames.maxGapMs + INPUT_SLACK_MS);
      expect(errors).toEqual([]);
    });
  }
});

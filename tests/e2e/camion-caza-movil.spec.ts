import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { DEFAULT_FINISH_ID, FINISHES } from "./utils/finishes";
import { productionDetails } from "./utils/production";
import { checkMobileCycle, vehicle } from "./utils/vehicles";

/**
 * El camión y el caza en el perfil de móvil emulado (proyecto «movil», Pixel 7,
 * CA7): se transforman y vuelven con toques, con la calidad reducida, en el
 * acabado más ligero, el del contorno y el de fuego y resplandor; y el robot
 * termina entero dentro del lienzo por arriba (caja del rig proyectada con la
 * cámara final, que publica el panel de diagnóstico).
 */
const MOBILE_FINISH_IDS = ["low-poly-plano", "comic", "infernal"] as const;
const MOBILE_TEST_TIMEOUT = 150_000;

test.describe("camión y caza en móvil", () => {
  test.describe.configure({ timeout: MOBILE_TEST_TIMEOUT });

  for (const finishId of MOBILE_FINISH_IDS) {
    const name = FINISHES.find((finish) => finish.id === finishId)?.name ?? finishId;
    for (const id of ["truck", "jet"] as const) {
      // Con el acabado por defecto, también en el subconjunto de producción.
      test(`${vehicle(id).name.toLowerCase()} · ${name}: transforma y vuelve con toques y el robot no queda cortado por arriba`, finishId === DEFAULT_FINISH_ID ? productionDetails() : {}, async ({
        page,
      }, testInfo) => {
        const errors = collectBrowserErrors(page);
        await checkMobileCycle(page, testInfo, id, finishId);
        expect(errors).toEqual([]);
      });
    }
  }
});

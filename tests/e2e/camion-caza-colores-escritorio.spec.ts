import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { FINISHES } from "./utils/finishes";
import { FULL_SIZE_FINISH, sizeDetails } from "./utils/resolution";
import { checkZoneColors, vehicle } from "./utils/vehicles";

/**
 * Colores por zona del camión y del caza en los siete acabados (proyecto
 * «escritorio», CA5), con el mismo criterio que el coche y la moto: cada una
 * de las cuatro zonas cambia `data-colors` y la imagen del lienzo como
 * vehículo, y la zona Luces también como robot (ojos, y faros o luces de
 * navegación).
 *
 * Una prueba por vehículo y acabado, con todas sus zonas en la misma página.
 * Con `?debug=1` la cámara, el robot y el entorno están quietos, así que la
 * imagen solo cambia por el color.
 */
const COLOR_TEST_TIMEOUT = 240_000;

test.describe("colores por zona del camión y del caza en los siete acabados", () => {
  test.describe.configure({ timeout: COLOR_TEST_TIMEOUT });

  for (const finish of FINISHES) {
    for (const id of ["truck", "jet"] as const) {
      test(`${vehicle(id).name.toLowerCase()} · ${finish.name}: cada zona cambia data-colors y el lienzo (vehículo) y Luces también como robot`, sizeDetails(finish.id === FULL_SIZE_FINISH), async ({
        page,
      }, testInfo) => {
        const errors = collectBrowserErrors(page);
        await checkZoneColors(page, testInfo, id, finish.id);
        expect(errors).toEqual([]);
      });
    }
  }
});

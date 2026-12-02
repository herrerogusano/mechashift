import { expect, test } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import { finishSelect } from "./utils/finishes";
import { openScene, STATE_TIMEOUT } from "./utils/transform";

test.describe("accesibilidad de la página principal", () => {
  test("sin violaciones serias ni críticas de axe y controles con nombre en ambos estados", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page);
    await expect(page.getByRole("heading", { level: 1, name: "MechaShift" })).toBeVisible();
    await expect(page.getByRole("img", { name: /coche low-poly que se transforma en robot/ })).toBeVisible();
    await expect(finishSelect(page)).toBeVisible();
    await expect(finishSelect(page)).toHaveAccessibleName("Acabado");

    expect(await blockingViolations(page)).toEqual([]);

    const transform = page.getByRole("button", { name: "Transformar" });
    await expect(transform).toBeVisible();
    await transform.focus();
    await expect(transform).toBeFocused();
    // Con el foco en el botón, la barra espaciadora lo activa (una sola vez).
    await page.keyboard.press("Space");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });

    const back = page.getByRole("button", { name: "Volver" });
    await expect(back).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Robot");
    expect(await blockingViolations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { openScene, STATE_TIMEOUT } from "./utils/transform";

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ""))
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
}

test.describe("accesibilidad de la página principal", () => {
  test("sin violaciones serias ni críticas de axe y botón con nombre en ambos estados", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page);
    await expect(page.getByRole("heading", { level: 1, name: "MechaShift" })).toBeVisible();
    await expect(page.getByRole("img", { name: /coche low-poly que se transforma en robot/ })).toBeVisible();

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

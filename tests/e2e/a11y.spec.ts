import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

test.describe("accesibilidad de la página principal", () => {
  test("muestra el título y no tiene violaciones serias ni críticas de axe", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "MechaShift" })).toBeVisible();
    await expect(page.getByTestId("scene")).toHaveAttribute("data-webgl", "ready");

    const results = await new AxeBuilder({ page }).analyze();
    const blocking = results.violations
      .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ""))
      .map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        targets: violation.nodes.map((node) => node.target.join(" ")),
      }));

    expect(blocking).toEqual([]);
  });
});

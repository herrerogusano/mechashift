import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

export interface BlockingViolation {
  readonly id: string;
  readonly impact: string | null | undefined;
  readonly targets: readonly string[];
}

/** Violaciones de axe de impacto `serious` o `critical` en la página. */
export async function blockingViolations(page: Page): Promise<BlockingViolation[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ""))
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
}

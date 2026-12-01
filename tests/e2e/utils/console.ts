import type { Page } from "@playwright/test";

/**
 * Recoge los errores de consola y las excepciones no capturadas de la página
 * desde el momento de la llamada. Se llama antes de `page.goto`.
 */
export function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  return errors;
}

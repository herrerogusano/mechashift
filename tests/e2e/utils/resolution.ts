/**
 * Resolución de las pruebas E2E (ver el comentario de `projects` en
 * `playwright.config.ts`).
 *
 * Casi todas las pruebas se ejecutan con la densidad de píxeles del navegador
 * reducida (lienzo de 640 × 360 en escritorio y de 309 × 629 en móvil). Las
 * pruebas de escritorio que deben ejecutarse a tamaño real llevan la etiqueta
 * `FULL_SIZE_TAG`: en escritorio solo se ejecutan en el proyecto
 * `FULL_SIZE_PROJECT`. La lista está en `playwright.config.ts`.
 */
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

export const FULL_SIZE_TAG = "@tamano-real";
/** Proyecto de escritorio a tamaño real (densidad 1, lienzo de 1280 × 720). */
export const FULL_SIZE_PROJECT = "escritorio-real";

/**
 * Acabado con el que cada vehículo comprueba sus cuatro zonas de color a tamaño
 * real (la zona Luces en vehículo son unos pocos píxeles). Los demás acabados
 * se comprueban a resolución reducida.
 */
export const FULL_SIZE_FINISH = "low-poly-plano";

/**
 * Anota el tamaño del lienzo WebGL (píxeles del búfer de dibujo) y comprueba
 * que corresponde al proyecto: en el de tamaño real, tantos píxeles como la
 * ventana en píxeles CSS (densidad 1); en los demás, menos (resolución
 * reducida). Así una prueba fina no puede ejecutarse a resolución reducida sin
 * que se note, ni las demás volver a tamaño real.
 */
export async function checkCanvasResolution(page: Page, scope: Locator, testInfo: TestInfo): Promise<void> {
  const size = await scope
    .locator("canvas")
    .first()
    .evaluate((node) => (node instanceof HTMLCanvasElement ? { width: node.width, height: node.height } : null));
  const viewport = page.viewportSize();
  testInfo.annotations.push({
    type: "lienzo (px) · ventana (px CSS)",
    description: `${size?.width ?? "?"} × ${size?.height ?? "?"} · ${viewport?.width ?? "?"} × ${viewport?.height ?? "?"}`,
  });
  expect(size, "el lienzo tiene tamaño").not.toBeNull();
  expect(viewport, "la ventana tiene tamaño").not.toBeNull();
  if (testInfo.project.name === FULL_SIZE_PROJECT) {
    expect(size, "prueba a tamaño real: el lienzo debe tener la resolución de la ventana").toEqual({
      width: viewport?.width,
      height: viewport?.height,
    });
  } else {
    expect(size?.width ?? Infinity, "prueba a resolución reducida: el lienzo debe ser menor que la ventana").toBeLessThan(
      viewport?.width ?? 0,
    );
  }
}

/** Detalles de una prueba: con la etiqueta de tamaño real si `fullSize` es cierto. */
export function sizeDetails(fullSize: boolean): { tag: string[] } {
  return { tag: fullSize ? [FULL_SIZE_TAG] : [] };
}

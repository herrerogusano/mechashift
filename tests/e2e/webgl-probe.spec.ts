import { expect, test } from "@playwright/test";

import { captureCanvas, readWebGLInfo, waitForAnimationFrames } from "./utils/canvas";
import { collectBrowserErrors } from "./utils/console";
import { diffRatio, nonUniformRatio } from "./utils/pixels";

/**
 * Proporción mínima de píxeles distintos del primero para considerar que el
 * lienzo tiene contenido (no está vacío, sin borrar ni de un solo color).
 * La escena real (fondo, suelo, poliedro y sombra) supera el 30 %.
 */
const MIN_NON_UNIFORM_RATIO = 0.05;

/**
 * Proporción mínima de píxeles que deben cambiar entre dos capturas separadas
 * en el tiempo para dar por visible la animación. Con la escena detenida la
 * diferencia es 0; con el poliedro girando supera ampliamente este umbral.
 */
const MIN_ANIMATION_DIFF_RATIO = 0.01;

/** Fotogramas de `requestAnimationFrame` entre las dos capturas (≈0,5 s a 60 Hz). */
const FRAMES_BETWEEN_CAPTURES = 30;

test.describe("sonda WebGL", () => {
  test("renderiza una escena animada en el lienzo, sin errores de consola", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);

    await page.goto("/");
    const scene = page.getByTestId("scene");
    await expect(scene).toHaveAttribute("data-webgl", "ready");

    const info = await readWebGLInfo(scene);
    expect(info, "el lienzo debe tener un contexto WebGL 2").not.toBeNull();
    expect(info?.isWebGL2).toBe(true);
    expect(info?.contextLost).toBe(false);
    expect(info?.drawingBufferWidth).toBeGreaterThan(0);
    expect(info?.drawingBufferHeight).toBeGreaterThan(0);
    // La configuración de Playwright fuerza el rasterizador por software.
    expect(info?.renderer).toMatch(/SwiftShader/i);
    testInfo.annotations.push({ type: "renderer", description: info?.renderer ?? "" });

    const first = await captureCanvas(scene);
    const uniformity = nonUniformRatio(first);
    testInfo.annotations.push({ type: "nonUniformRatio", description: uniformity.toFixed(4) });
    expect(uniformity, "el lienzo no debe ser de un solo color").toBeGreaterThan(MIN_NON_UNIFORM_RATIO);

    await waitForAnimationFrames(page, FRAMES_BETWEEN_CAPTURES);
    const second = await captureCanvas(scene);
    const change = diffRatio(first, second);
    testInfo.annotations.push({ type: "diffRatio", description: change.toFixed(4) });
    expect(change, "dos capturas separadas en el tiempo deben diferir").toBeGreaterThan(
      MIN_ANIMATION_DIFF_RATIO,
    );

    expect(errors).toEqual([]);
  });
});

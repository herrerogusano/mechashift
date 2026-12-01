import type { Locator, Page } from "@playwright/test";

import type { RgbaImage } from "./pixels";

/**
 * Anchura máxima de la captura. El lienzo se reescala en el navegador antes de
 * enviarlo a Node: basta para detectar cambios y evita mover millones de bytes
 * en pantallas con densidad de píxeles alta.
 */
export const CAPTURE_MAX_WIDTH = 256;

interface EncodedCapture {
  readonly width: number;
  readonly height: number;
  readonly base64: string;
}

/**
 * Captura los píxeles del `<canvas>` WebGL contenido en `scope`.
 *
 * Copia el lienzo a un lienzo 2D con `drawImage` y lee el resultado con
 * `getImageData`. Requiere que el lienzo WebGL use
 * `preserveDrawingBuffer: true`; si no, el búfer puede estar ya borrado cuando
 * se lee y la captura sale vacía.
 */
export async function captureCanvas(scope: Locator): Promise<RgbaImage> {
  const encoded = await scope.locator("canvas").first().evaluate(
    (node, maxWidth): EncodedCapture => {
      if (!(node instanceof HTMLCanvasElement)) {
        throw new Error("El elemento capturado no es un <canvas>");
      }
      if (node.width === 0 || node.height === 0) {
        throw new Error("El lienzo no tiene tamaño");
      }
      const scale = Math.min(1, maxWidth / node.width);
      const width = Math.max(1, Math.round(node.width * scale));
      const height = Math.max(1, Math.round(node.height * scale));
      const target = document.createElement("canvas");
      target.width = width;
      target.height = height;
      const context = target.getContext("2d");
      if (!context) {
        throw new Error("No se pudo crear el contexto 2D de captura");
      }
      context.drawImage(node, 0, 0, width, height);
      const bytes = context.getImageData(0, 0, width, height).data;
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return { width, height, base64: btoa(binary) };
    },
    CAPTURE_MAX_WIDTH,
  );

  return {
    width: encoded.width,
    height: encoded.height,
    data: new Uint8Array(Buffer.from(encoded.base64, "base64")),
  };
}

/**
 * Espera a que el navegador ejecute `frames` llamadas a
 * `requestAnimationFrame`. Es una espera basada en el avance real del bucle de
 * render, no en un tiempo fijo.
 */
export async function waitForAnimationFrames(page: Page, frames: number): Promise<void> {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let remaining = count;
        const tick = () => {
          remaining -= 1;
          if (remaining <= 0) {
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
    frames,
  );
}

export interface WebGLInfo {
  readonly isWebGL2: boolean;
  readonly contextLost: boolean;
  readonly renderer: string;
  readonly drawingBufferWidth: number;
  readonly drawingBufferHeight: number;
}

/**
 * Lee el contexto WebGL ya creado en el `<canvas>` de `scope`. Un lienzo
 * devuelve su contexto existente al pedir el mismo tipo, así que no se crea
 * uno nuevo. Devuelve `null` si el lienzo no tiene contexto WebGL 2.
 */
export async function readWebGLInfo(scope: Locator): Promise<WebGLInfo | null> {
  return scope.locator("canvas").first().evaluate((node): WebGLInfo | null => {
    if (!(node instanceof HTMLCanvasElement)) {
      return null;
    }
    const gl = node.getContext("webgl2");
    if (!gl) {
      return null;
    }
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    return {
      isWebGL2: gl instanceof WebGL2RenderingContext,
      contextLost: gl.isContextLost(),
      renderer,
      drawingBufferWidth: gl.drawingBufferWidth,
      drawingBufferHeight: gl.drawingBufferHeight,
    };
  });
}

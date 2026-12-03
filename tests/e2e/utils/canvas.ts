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

export interface AnimationCaptures {
  readonly first: RgbaImage;
  readonly second: RgbaImage;
  /** `data-transform-state` del contenedor en el momento de cada captura. */
  readonly states: readonly [string, string];
  /** Inicio y fin de la llamada de cada captura, en ms desde que empezó la ida. */
  readonly timesMs: readonly number[];
  /** Fotogramas dibujados durante la ida (desde la primera captura). */
  readonly frames: number;
  /** Mayor hueco entre dos fotogramas seguidos de la ida, en ms. */
  readonly maxGapMs: number;
  /**
   * La segunda captura cumple la separación pedida (fotogramas y tiempo). Si un
   * parón deja pocos fotogramas en la ida, es el último fotograma de la ida,
   * aunque esté más cerca de la primera.
   */
  readonly separated: boolean;
}

const ANIMATION_CAPTURES_KEY = "__animationCaptures";

/**
 * Prepara dos capturas del lienzo durante la ida, tomadas dentro de la página
 * sin idas y vueltas a Node: la primera en el primer fotograma con
 * `data-transform-state="transforming"` y la segunda en el último fotograma
 * que todavía es de la ida, preferiblemente al menos `frames` fotogramas y
 * `minSeparationMs` después de la primera (`separated`). Como la candidata se
 * renueva en cada fotograma de la ida, un parón no la empuja fuera de la ida:
 * las dos capturas son siempre de `transforming` si la ida dibujó al menos
 * dos fotogramas. Anota además los fotogramas de la ida y el mayor hueco entre
 * ellos. Se llama antes de pulsar «Transformar»; el resultado se lee con
 * `readAnimationCaptures`.
 */
export async function armAnimationCaptures(scope: Locator, frames: number, minSeparationMs: number): Promise<void> {
  await scope.evaluate(
    (container, { count, maxWidth, key, minGap }) => {
      const canvas = container.querySelector("canvas");
      if (!(canvas instanceof HTMLCanvasElement) || canvas.width === 0) {
        throw new Error("No hay un <canvas> con tamaño en el contenedor");
      }
      const result: { images: EncodedCapture[]; states: string[]; times: number[]; done: boolean } = {
        images: [],
        states: [],
        times: [],
        done: false,
      };
      Reflect.set(window, key, result);
      {
        const scale = Math.min(1, maxWidth / canvas.width);
        const width = Math.max(1, Math.round(canvas.width * scale));
        const height = Math.max(1, Math.round(canvas.height * scale));
        // `createImageBitmap` fija la imagen del lienzo en el momento de la llamada pero
        // la copia sin bloquear el hilo principal: leer los píxeles con `drawImage` en
        // mitad de la ida tardaba hasta 4 s con un acabado pesado y la ida terminaba antes
        // de la segunda captura.
        const encode = (bitmap: ImageBitmap): EncodedCapture => {
          const target = document.createElement("canvas");
          target.width = width;
          target.height = height;
          const context = target.getContext("2d");
          if (!context) throw new Error("No se pudo crear el contexto 2D de captura");
          context.drawImage(bitmap, 0, 0, width, height);
          bitmap.close();
          const bytes = context.getImageData(0, 0, width, height).data;
          let binary = "";
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          }
          return { width, height, base64: btoa(binary) };
        };
        const state = () => container.getAttribute("data-transform-state") ?? "";
        const snap = () => createImageBitmap(canvas, { resizeWidth: width, resizeHeight: height });
        let startedAt = 0;
        let first: Promise<ImageBitmap> | null = null;
        let firstTimes: [number, number] = [0, 0];
        let firstState = "";
        // Candidata a segunda captura: el fotograma más reciente que sigue en la ida, al menos
        // `count` fotogramas y `minGap` ms después de la primera. Se sustituye en cada fotograma.
        let candidate: { bitmap: Promise<ImageBitmap>; times: [number, number]; separated: boolean; state: string } | null = null;
        let framesAfterFirst = 0;
        let lastFrame = 0;
        let maxGap = 0;
        const finish = () => {
          const second = candidate;
          void Promise.all([first, second?.bitmap].filter((p): p is Promise<ImageBitmap> => p !== null && p !== undefined)).then(
            (bitmaps) => {
              result.images = bitmaps.map(encode);
              // Estado real de cada captura, leído en el momento de tomarla.
              result.states = [firstState, ...(second ? [second.state] : [])];
              result.times = [...firstTimes, ...(second ? second.times : [])];
              Reflect.set(result, "frames", framesAfterFirst + 1);
              Reflect.set(result, "maxGapMs", maxGap);
              Reflect.set(result, "separated", second?.separated ?? false);
              result.done = true;
            },
          );
        };
        const tick = (now: number) => {
          maxGap = Math.max(maxGap, now - lastFrame);
          lastFrame = now;
          if (state() !== "transforming") {
            finish();
            return;
          }
          framesAfterFirst += 1;
          const elapsed = performance.now() - startedAt;
          const separated = framesAfterFirst >= count && elapsed >= minGap;
          // Una candidata separada no se cambia por otra sin separar (no puede pasar: el tiempo
          // solo crece), y cualquier fotograma posterior de la ida sustituye a la anterior.
          const before = performance.now();
          const bitmap = snap();
          const previous = candidate;
          candidate = { bitmap, times: [before - startedAt, performance.now() - startedAt], separated, state: state() };
          if (previous) void previous.bitmap.then((b) => b.close());
          requestAnimationFrame(tick);
        };
        const observer = new MutationObserver(() => {
          if (state() !== "transforming") return;
          observer.disconnect();
          startedAt = performance.now();
          // Primer fotograma ya dibujado con la ida en marcha.
          requestAnimationFrame((now) => {
            const before = performance.now();
            first = snap();
            firstTimes = [before - startedAt, performance.now() - startedAt];
            firstState = state();
            lastFrame = now;
            requestAnimationFrame(tick);
          });
        });
        observer.observe(container, { attributes: true, attributeFilter: ["data-transform-state"] });
      }
    },
    { count: frames, maxWidth: CAPTURE_MAX_WIDTH, key: ANIMATION_CAPTURES_KEY, minGap: minSeparationMs },
  );
}

/** Lee las dos capturas preparadas con `armAnimationCaptures` (espera a que estén). */
export async function readAnimationCaptures(page: Page, timeout: number): Promise<AnimationCaptures> {
  await page.waitForFunction((key) => Reflect.get(Reflect.get(window, key) ?? {}, "done") === true, ANIMATION_CAPTURES_KEY, {
    timeout,
  });
  const encoded = await page.evaluate(
    (key) =>
      Reflect.get(window, key) as {
        images: EncodedCapture[];
        states: string[];
        times: number[];
        frames: number;
        maxGapMs: number;
        separated: boolean;
      },
    ANIMATION_CAPTURES_KEY,
  );
  const decode = (e: EncodedCapture | undefined): RgbaImage => {
    if (!e) throw new Error("Falta la primera captura de la ida");
    return { width: e.width, height: e.height, data: new Uint8Array(Buffer.from(e.base64, "base64")) };
  };
  const first = decode(encoded.images[0]);
  return {
    first,
    // Si la ida solo dibujó un fotograma no hay segunda captura: `states` lo dice ("") y la prueba falla.
    second: encoded.images[1] ? decode(encoded.images[1]) : first,
    states: [encoded.states[0] ?? "", encoded.states[1] ?? ""],
    timesMs: encoded.times,
    frames: encoded.frames,
    maxGapMs: encoded.maxGapMs,
    separated: encoded.separated,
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

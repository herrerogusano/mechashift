/**
 * Detección de soporte WebGL para la escena 3D.
 *
 * `three` (r163 en adelante) solo admite WebGL 2, así que es el único contexto
 * que se comprueba. La función recibe la fábrica de lienzos para poder
 * probarse sin navegador.
 */

/** Valores del atributo `data-webgl` del contenedor de la escena. */
export type WebGLStatus = "pending" | "ready" | "unsupported";

interface ContextProbeCanvas {
  getContext(contextId: "webgl2"): unknown;
}

export function isWebGL2Available(createCanvas: () => ContextProbeCanvas): boolean {
  try {
    return createCanvas().getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

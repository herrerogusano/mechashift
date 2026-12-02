import gsap from "gsap";
import { afterEach, describe, expect, it } from "vitest";

import { EPIC_RHYTHM, remap } from "@/lib/rhythm/epic";

import { TransformController } from "./transform-controller";

/** Fotograma lento simulado: mucho más que el umbral de 500 ms del suavizado de GSAP. */
const SLOW_FRAME_MS = 900;
/** Tolerancia en tiempo normalizado (cubre el coste del propio bucle de espera). */
const U_TOLERANCE = 0.05;

function busyWait(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // espera activa: bloquea el hilo como un fotograma muy lento
  }
}

describe("línea de tiempo en tiempo real", () => {
  let controller: TransformController | null = null;
  afterEach(() => controller?.dispose());

  it("un fotograma de 900 ms hace avanzar la ida 900 ms, no 33 ms (sin suavizado de GSAP)", () => {
    controller = new TransformController();
    controller.go(1);
    busyWait(SLOW_FRAME_MS);
    gsap.ticker.tick();
    const expectedU = SLOW_FRAME_MS / 1000 / EPIC_RHYTHM.duration;
    // Con el suavizado por defecto, el avance sería de 33 ms (u ≈ 0,009).
    expect(controller.progress).toBeGreaterThan(remap(expectedU - U_TOLERANCE));
    expect(controller.progress).toBeLessThan(remap(expectedU + U_TOLERANCE));
    expect(controller.getState()).toBe("transforming");
  });

  it("tras 3,6 s reales con pocos fotogramas la ida ha terminado en robot", () => {
    controller = new TransformController();
    controller.go(1);
    for (let i = 0; i < 4; i += 1) {
      busyWait(SLOW_FRAME_MS + 100);
      gsap.ticker.tick();
    }
    expect(controller.progress).toBe(1);
    expect(controller.getState()).toBe("robot");
  });
});

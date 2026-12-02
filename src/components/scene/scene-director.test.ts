import gsap from "gsap";
import { PerspectiveCamera, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it } from "vitest";

import { EPIC_RHYTHM, epicCamera } from "@/lib/rhythm/epic";
import { initialCamera } from "@/lib/scene/framing";

import { SceneDirector } from "./scene-director";
import { TransformController } from "./transform-controller";

/** Fotogramas muy lentos: la ida termina sin que la escena llegue a dibujar p = 1. */
const SLOW_FRAME_MS = 1300;
const ANGLE_TOLERANCE = 1e-6;

function busyWait(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // espera activa: bloquea el hilo como un fotograma muy lento
  }
}

/** Elemento mínimo para la órbita del usuario (OrbitControls) en Node. */
function fakeCanvas(): HTMLElement {
  const listeners = { addEventListener() {}, removeEventListener() {} };
  const element = {
    ...listeners,
    style: {},
    ownerDocument: listeners,
    getRootNode: () => listeners,
    setPointerCapture() {},
    releasePointerCapture() {},
    clientWidth: 1280,
    clientHeight: 720,
  };
  return element as unknown as HTMLElement;
}

function normalizeAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

describe("director de la escena: cámara épica", () => {
  let controller: TransformController | null = null;
  afterEach(() => controller?.dispose());

  it("al terminar la ida la cámara queda en la pose final de la trayectoria épica aunque no se haya dibujado p = 1", () => {
    controller = new TransformController();
    const director = new SceneDirector(controller);
    const camera = new PerspectiveCamera(30, 16 / 9, 0.1, 300);
    const start = initialCamera();
    camera.position.set(...start.position);
    const gl = { domElement: fakeCanvas() } as unknown as WebGLRenderer;
    const unmount = director.mount({ gl, camera, scene: undefined as never });

    controller.go(1);
    // Ningún fotograma de la escena: solo avanza la línea de tiempo, con fotogramas de más de 1 s.
    const frames = Math.ceil((EPIC_RHYTHM.duration * 1000) / SLOW_FRAME_MS) + 1;
    for (let i = 0; i < frames; i += 1) {
      busyWait(SLOW_FRAME_MS);
      gsap.ticker.tick();
    }
    expect(controller.getState()).toBe("robot");

    const end = epicCamera(1);
    const [x, y, z] = [camera.position.x, camera.position.y, camera.position.z];
    const horizontal = Math.hypot(x, z);
    // Acimut final (contrapicado frontal), elevación y distancia de la trayectoria en p = 1.
    expect(Math.abs(normalizeAngle(Math.atan2(x, z) - EPIC_RHYTHM.camEndAz))).toBeLessThan(ANGLE_TOLERANCE);
    expect(Math.atan2(y - end.ty, horizontal)).toBeCloseTo(end.el, 6);
    expect(Math.hypot(x, y - end.ty, z)).toBeCloseTo(end.dist, 6);
    unmount();
    director.dispose();
  }, 20_000);
});

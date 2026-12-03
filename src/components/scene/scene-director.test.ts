import gsap from "gsap";
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  NoToneMapping,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from "three";
import { afterEach, describe, expect, it } from "vitest";

import { EPIC_RHYTHM, epicCamera } from "@/lib/rhythm/epic";
import { CAR_RIG } from "@/lib/rigs/car";
import { TRUCK_RIG } from "@/lib/rigs/truck";
import type { Rig } from "@/lib/rigs/types";
import { initialCamera } from "@/lib/scene/framing";

import type { FinishRuntime } from "./finish-runtime";
import { SceneDirector, warmUpRender } from "./scene-director";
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

  /** Renderer mínimo para montar la órbita y acoplar un acabado en Node. */
  function fakeRenderer(): WebGLRenderer {
    return {
      domElement: fakeCanvas(),
      setClearColor() {},
      compile() {},
      render() {},
      getPixelRatio: () => 1,
    } as unknown as WebGLRenderer;
  }

  /** Acabado mínimo (sin entorno, reflejos ni postproceso) con el rig dado. */
  function fakeRuntime(rig: Rig): FinishRuntime {
    return {
      rig,
      finish: {
        renderer: { toneMapping: NoToneMapping, exposure: 1 },
        createEnvironment: () => ({ object: new Group(), fog: null, background: null, dispose() {} }),
        effects: { shakeMultiplier: 1, sparks: { speed: 1 } },
      },
    } as unknown as FinishRuntime;
  }

  function setUp() {
    controller = new TransformController();
    const director = new SceneDirector(controller);
    const camera = new PerspectiveCamera(30, 16 / 9, 0.1, 300);
    camera.position.set(...initialCamera().position);
    const context = { gl: fakeRenderer(), camera, scene: new Scene() };
    const unmount = director.mount(context);
    return { controller, director, camera, context, unmount };
  }

  /** Avanza la ida sin dibujar ningún fotograma de la escena, con fotogramas de más de 1 s. */
  function runForwardWithoutFrames(transform: TransformController): void {
    transform.go(1);
    const frames = Math.ceil((EPIC_RHYTHM.duration * 1000) / SLOW_FRAME_MS) + 1;
    for (let i = 0; i < frames; i += 1) {
      busyWait(SLOW_FRAME_MS);
      gsap.ticker.tick();
    }
    expect(transform.getState()).toBe("robot");
  }

  /** La cámara está en la pose final de la trayectoria épica con la escala de encuadre `scale`. */
  function expectEpicEnd(camera: PerspectiveCamera, scale: number): void {
    const end = epicCamera(1);
    const [x, y, z] = [camera.position.x, camera.position.y, camera.position.z];
    const horizontal = Math.hypot(x, z);
    const ty = end.ty * scale;
    // Acimut final (contrapicado frontal), elevación y distancia de la trayectoria en p = 1.
    expect(Math.abs(normalizeAngle(Math.atan2(x, z) - EPIC_RHYTHM.camEndAz))).toBeLessThan(ANGLE_TOLERANCE);
    expect(Math.atan2(y - ty, horizontal)).toBeCloseTo(end.el, 6);
    expect(Math.hypot(x, y - ty, z)).toBeCloseTo(end.dist * scale, 6);
  }

  it("al terminar la ida la cámara queda en la pose final de la trayectoria épica aunque no se haya dibujado p = 1", () => {
    const { controller: transform, director, camera, context, unmount } = setUp();
    const detach = director.attach(fakeRuntime(CAR_RIG), context, "high");

    runForwardWithoutFrames(transform);

    expectEpicEnd(camera, CAR_RIG.cameraScale);
    detach();
    unmount();
    director.dispose();
  }, 20_000);

  it("el encuadre final usa la escala de cámara del rig acoplado (camión), no la del coche", () => {
    const { controller: transform, director, camera, context, unmount } = setUp();
    const detach = director.attach(fakeRuntime(TRUCK_RIG), context, "high");
    expect(TRUCK_RIG.cameraScale).not.toBe(CAR_RIG.cameraScale);

    runForwardWithoutFrames(transform);

    expectEpicEnd(camera, TRUCK_RIG.cameraScale);
    detach();
    unmount();
    director.dispose();
  }, 20_000);

  it("si la ida empieza sin rig acoplado, la trayectoria espera al rig y usa su escala", () => {
    const { controller: transform, director, camera, context, unmount } = setUp();
    const mounted = camera.position.toArray();
    transform.go(1);
    gsap.ticker.tick();
    // Sin rig, la cámara épica no arranca con una escala supuesta.
    expect(camera.position.toArray()).toEqual(mounted);
    const detach = director.attach(fakeRuntime(TRUCK_RIG), context, "high");
    const frames = Math.ceil((EPIC_RHYTHM.duration * 1000) / SLOW_FRAME_MS) + 1;
    for (let i = 0; i < frames; i += 1) {
      busyWait(SLOW_FRAME_MS);
      gsap.ticker.tick();
    }
    expect(transform.getState()).toBe("robot");

    expectEpicEnd(camera, TRUCK_RIG.cameraScale);
    detach();
    unmount();
    director.dispose();
  }, 20_000);

  it("sin ningún rig acoplado la ida termina sin trayectoria épica (no supone la escala del coche)", () => {
    const { controller: transform, director, camera, unmount } = setUp();
    const mounted = camera.position.toArray();

    runForwardWithoutFrames(transform);

    expect(camera.position.toArray()).toEqual(mounted);
    unmount();
    director.dispose();
  }, 20_000);
});

describe("dibujo de calentamiento al montar un acabado", () => {
  function sceneWithObjects() {
    const scene = new Scene();
    const visible = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    // Fuera de cuadro al empezar, como el panel de luz cenital del metálico.
    const overhead = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    overhead.position.set(0, 9, 0);
    const alwaysDrawn = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    alwaysDrawn.frustumCulled = false;
    scene.add(visible, overhead, alwaysDrawn);
    return { scene, objects: [visible, overhead, alwaysDrawn] };
  }

  it("dibuja una vez con todos los objetos sin descarte por frustum y lo restaura después", () => {
    const { scene, objects } = sceneWithObjects();
    const seen: boolean[][] = [];
    const renderer = {
      render() {
        seen.push(objects.map((o) => o.frustumCulled));
      },
    } as unknown as WebGLRenderer;
    warmUpRender(renderer, scene, new PerspectiveCamera());
    expect(seen).toEqual([[false, false, false]]);
    expect(objects.map((o) => o.frustumCulled)).toEqual([true, true, false]);
  });

  it("restaura el descarte por frustum aunque el dibujo falle", () => {
    const { scene, objects } = sceneWithObjects();
    const renderer = {
      render() {
        throw new Error("contexto perdido");
      },
    } as unknown as WebGLRenderer;
    expect(() => warmUpRender(renderer, scene, new PerspectiveCamera())).toThrow("contexto perdido");
    expect(objects.map((o) => o.frustumCulled)).toEqual([true, true, false]);
  });
});

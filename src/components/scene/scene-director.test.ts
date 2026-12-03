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
import type { GeometryStyle } from "@/lib/finishes/types";
import { CAR_RIG } from "@/lib/rigs/car";
import { JET_RIG } from "@/lib/rigs/jet";
import { TRUCK_RIG } from "@/lib/rigs/truck";
import type { Rig } from "@/lib/rigs/types";
import { initialCamera, type SafeArea } from "@/lib/scene/framing";
import { createPrimitiveGeometry } from "@/lib/three/geometry";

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

describe("director de la escena: lente en pantallas compactas", () => {
  let controller: TransformController | null = null;
  afterEach(() => controller?.dispose());

  /** Pixel 7 en vertical: telemetría hasta el 13 % y barra desde el 80 %. */
  const PHONE_ASPECT = 412 / 839;
  const PHONE_SAFE: SafeArea = { top: 0.13, bottom: 0.8, side: 0.025 };
  /** Tolerancia del encaje (fracción del lienzo): la órbita ajusta la cámara en el fotograma en unas cienmilésimas. */
  const EPS = 1e-4;
  const STYLE: GeometryStyle = { rounded: false, bevel: 0, bevelSegments: 1, cylinderSegments: 8 };

  /** Grupo del rig como `RigModel`: un grupo por pieza con sus mallas. */
  function rigGroup(rig: Rig, director: SceneDirector): Group {
    const root = new Group();
    for (const part of rig.parts) {
      const group = new Group();
      for (const shape of part.shapes) {
        const mesh = new Mesh(createPrimitiveGeometry(shape.primitive, STYLE), new MeshBasicMaterial());
        mesh.position.set(...(shape.offset ?? [0, 0, 0]));
        mesh.rotation.set(...(shape.rotation ?? [0, 0, 0]));
        mesh.scale.set(...(shape.scale ?? [1, 1, 1]));
        group.add(mesh);
      }
      root.add(group);
      director.registerPart(part.id, group);
    }
    director.setRigGroup(root);
    return root;
  }

  function setUp(rig: Rig) {
    controller = new TransformController();
    const director = new SceneDirector(controller);
    const camera = new PerspectiveCamera(30, PHONE_ASPECT, 0.1, 300);
    camera.position.set(...initialCamera().position);
    const scene = new Scene();
    scene.add(rigGroup(rig, director));
    const gl = {
      domElement: fakeCanvas(),
      setClearColor() {},
      compile() {},
      render() {},
      getPixelRatio: () => 1,
      info: { reset() {}, autoReset: true },
    } as unknown as WebGLRenderer;
    const context = { gl, camera, scene };
    const unmount = director.mount(context);
    const runtime = {
      rig,
      partIds: rig.parts.map((part) => part.id),
      finish: {
        renderer: { toneMapping: NoToneMapping, exposure: 1 },
        camera: { fov: 30, sweep: 0.32 },
        createEnvironment: () => ({ object: new Group(), fog: null, background: null, dispose() {} }),
        effects: { shakeMultiplier: 1, sparks: { speed: 1 }, eyeLight: 1 },
      },
    } as unknown as FinishRuntime;
    const detach = director.attach(runtime, context, "low");
    const frame = () => director.frame(context, 1 / 60, 0);
    const cleanUp = () => {
      detach();
      unmount();
      director.dispose();
    };
    return { controller, director, camera, frame, cleanUp };
  }

  /** Pixel 7 con la barra del navegador visible (60 px menos) y el Pixel 7 apaisado. */
  const RESIZED_ASPECT = 412 / 779;
  const LANDSCAPE_ASPECT = 863 / 360;

  /**
   * La lente no deforma: la cámara conserva el aspect del lienzo y la proyección
   * escala igual x e y (`elements[0] / elements[5] = 1 / aspect`, como sin lente).
   */
  function expectUndistorted(camera: PerspectiveCamera, aspect: number, label: string): void {
    expect(camera.aspect, `${label}: aspect`).toBeCloseTo(aspect, 12);
    const m = camera.projectionMatrix.elements;
    expect((m[0] ?? NaN) / (m[5] ?? NaN), `${label}: proporción de la proyección`).toBeCloseTo(1 / aspect, 9);
  }

  function expectInsideSafeArea(director: SceneDirector, camera: PerspectiveCamera, label: string): void {
    const bounds = director.rigScreenBounds(camera);
    expect(bounds, label).not.toBeNull();
    if (!bounds) return;
    expect(bounds.top, `${label}: arriba`).toBeGreaterThanOrEqual(PHONE_SAFE.top - EPS);
    expect(bounds.bottom, `${label}: abajo`).toBeLessThanOrEqual(PHONE_SAFE.bottom + EPS);
    expect(bounds.left, `${label}: izquierda`).toBeGreaterThanOrEqual(PHONE_SAFE.side - EPS);
    expect(bounds.right, `${label}: derecha`).toBeLessThanOrEqual(1 - PHONE_SAFE.side + EPS);
    // El centro de la plataforma (eje de la órbita) queda en el centro horizontal de la zona.
    expect(director.platformScreenPoint(camera).x, `${label}: plataforma centrada`).toBeCloseTo(0.5, 9);
  }

  for (const rig of [CAR_RIG, TRUCK_RIG, JET_RIG]) {
    it(`${rig.id}: sin zona visible la proyección es la del diseño; con ella, el vehículo y el robot caben dentro`, () => {
      const { controller: transform, director, camera, frame, cleanUp } = setUp(rig);
      frame();
      expect(camera.zoom).toBe(1);
      expect(camera.view?.enabled ?? false).toBe(false);

      director.setSafeArea(PHONE_SAFE);
      frame();
      expect(camera.zoom).toBeLessThanOrEqual(1);
      expect(camera.view?.enabled, "la lente desplaza la imagen").toBe(true);
      expectUndistorted(camera, PHONE_ASPECT, `${rig.id} · vehículo`);
      expectInsideSafeArea(director, camera, `${rig.id} · vehículo`);

      // Al redimensionar (barra del navegador, giro del teléfono) R3F cambia el aspect y
      // actualiza la proyección; la lente se recalcula sin deformar.
      for (const aspect of [RESIZED_ASPECT, LANDSCAPE_ASPECT, PHONE_ASPECT]) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        frame();
        expectUndistorted(camera, aspect, `${rig.id} · vehículo · aspect ${aspect.toFixed(3)}`);
      }

      // Robot con la cámara épica final (la ida sin dibujar fotogramas intermedios).
      transform.go(1);
      const frames = Math.ceil((EPIC_RHYTHM.duration * 1000) / SLOW_FRAME_MS) + 1;
      for (let i = 0; i < frames; i += 1) {
        busyWait(SLOW_FRAME_MS);
        gsap.ticker.tick();
      }
      expect(transform.getState()).toBe("robot");
      frame();
      expectUndistorted(camera, PHONE_ASPECT, `${rig.id} · robot`);
      expectInsideSafeArea(director, camera, `${rig.id} · robot`);

      // Al quitar la zona visible (escritorio) vuelve la proyección del diseño.
      director.setSafeArea(null);
      frame();
      expect(camera.zoom).toBe(1);
      expect(camera.view?.enabled ?? false).toBe(false);
      cleanUp();
    }, 20_000);
  }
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

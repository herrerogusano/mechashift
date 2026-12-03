/**
 * Director de la escena: todo lo que ocurre en cada fotograma, en el mismo
 * orden que el bucle del núcleo común de las referencias de diseño.
 *
 * 1. Poses de las piezas con `poseAt` y la curva de frenado del acabado.
 * 2. Balanceo del robot en reposo, ojos y luz de los ojos.
 * 3. Cámara: trayectoria épica durante la transformación o encuadre normal
 *    que respeta la órbita del usuario.
 * 4. Chispas y entorno animado del acabado.
 * 5. Render (o postproceso del acabado) con la sacudida de cámara al encajar.
 *
 * El director vive lo mismo que el lienzo (órbita, cámara, sacudida y
 * chispas). El acabado se le acopla con `attach` y se desacopla al cambiarlo,
 * sin perder la cámara ni el estado de la transformación.
 *
 * Es una clase sin React para que la escena pueda mutar objetos de three.js
 * sin pelear con las reglas de inmutabilidad de los hooks.
 */

import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  PerspectiveCamera,
  PMREMGenerator,
  Vector3,
  type Camera,
  type Group,
  type Object3D,
  type PointLight,
  type Scene,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import type { FinishEnvironment, RenderPipeline } from "@/lib/finishes/types";
import { parkMiller, smoothRange, type Vec3 } from "@/lib/math";
import { createEpicCameraPath, decayShake, EPIC_RHYTHM, type OrbitPose } from "@/lib/rhythm/epic";
import { poseAt } from "@/lib/rigs/pose";
import {
  fieldOfView,
  fitLens,
  framingFactor,
  framingStep,
  initialCamera,
  lensCameraPoses,
  mixLens,
  NEUTRAL_LENS,
  ORBIT_LIMITS,
  unionExtents,
  type Lens,
  type NdcExtents,
  type SafeArea,
} from "@/lib/scene/framing";
import type { QualityLevel } from "@/lib/scene/quality";
import { SparkSystem } from "@/lib/scene/sparks";

import type { FinishRuntime } from "./finish-runtime";
import type { TransformController } from "./transform-controller";

/** Paso máximo de simulación por fotograma, en segundos. */
const MAX_FRAME_DT = 0.05;
/** Variación mínima del factor de encuadre que se aplica a la cámara. */
const FRAMING_EPSILON = 1e-6;
/** Balanceo del robot en reposo: frecuencia (rad/s) y amplitud (unidades). */
const IDLE_BOB_SPEED = 1.7;
const IDLE_BOB_AMPLITUDE = 0.018;
/** Luz de los ojos: separación delante de la cabeza. */
const EYE_LIGHT_FORWARD = 0.5;
/** Brillo mínimo de los ojos apagados, como fracción del brillo del acabado. */
const EYES_OFF_LEVEL = 0.03;
/** Semillas de las chispas y de la sacudida (deterministas). */
const SPARKS_SEED = 1337;
const SHAKE_SEED = 4242;
/** Fracción de la sacudida de encaje que se usa al aterrizar como vehículo. */
const LAND_SHAKE_FACTOR = 0.5;

export interface DirectorFlags {
  /**
   * Diagnóstico: sin giro automático, sin balanceo y con el reloj del entorno
   * parado, para que las capturas solo dependan de las poses y la cámara.
   */
  readonly debug: boolean;
  readonly reducedMotion: boolean;
}

/**
 * Caja del rig en pantalla, en fracciones del lienzo: 0 es el borde superior
 * (o izquierdo) y 1 el inferior (o derecho). Fuera de `[0, 1]`, el rig se sale
 * del lienzo por ese lado.
 */
/** Punto del lienzo en fracciones, como `ScreenBounds` (0 arriba o a la izquierda). */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ScreenBounds {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface RenderContext {
  readonly gl: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera;
}

function toVec3(v: { x: number; y: number; z: number }): Vec3 {
  return [v.x, v.y, v.z];
}

/** Monta el mapa de entorno de un acabado. Devuelve la función que lo retira y libera. */
function mountEnvironmentMap(runtime: FinishRuntime, gl: WebGLRenderer, scene: Scene): () => void {
  const spec = runtime.finish.environmentMap;
  if (!spec) return () => {};
  const pmrem = new PMREMGenerator(gl);
  const room = new RoomEnvironment();
  const target: WebGLRenderTarget = pmrem.fromScene(room, spec.blur);
  room.dispose();
  pmrem.dispose();
  scene.environment = target.texture;
  scene.environmentIntensity = spec.intensity;
  return () => {
    if (scene.environment === target.texture) scene.environment = null;
    scene.environmentIntensity = 1;
    target.dispose();
  };
}

/**
 * Dibuja la escena una vez con todos los objetos en cuadro (sin descarte por
 * frustum). Algunos rasterizadores (SwiftShader, y drivers de móvil) terminan de
 * preparar un programa la primera vez que dibujan con él, no al enlazarlo: sin
 * este dibujo, el primer objeto que entra en cuadro con la cámara épica para la
 * ida. El fotograma siguiente sobrescribe este dibujo.
 */
export function warmUpRender(gl: WebGLRenderer, scene: Scene, camera: Camera): void {
  const culled: Object3D[] = [];
  scene.traverse((object) => {
    if (object.frustumCulled) {
      culled.push(object);
      object.frustumCulled = false;
    }
  });
  try {
    gl.render(scene, camera);
  } finally {
    for (const object of culled) object.frustumCulled = true;
  }
}

export class SceneDirector {
  readonly sparkGeometry: BufferGeometry;

  private readonly sparks = new SparkSystem(parkMiller(SPARKS_SEED));
  private readonly shakeRandom = parkMiller(SHAKE_SEED);
  private readonly parts = new Map<string, Group>();
  private rigGroup: Group | null = null;
  private headLight: PointLight | null = null;
  private controls: OrbitControls | null = null;
  private runtime: FinishRuntime | null = null;
  private environment: FinishEnvironment | null = null;
  private pipeline: RenderPipeline | null = null;
  private cameraPath: ((p: number) => OrbitPose) | null = null;
  /** La ida ha empezado con la cámara épica pero todavía no hay rig del que leer su escala. */
  private epicCameraPending = false;
  private prevFraming: number;
  /** El diagnóstico ha fijado el encuadre de robot. */
  private scrubFramed = false;
  private shake = 0;
  /** Reloj del entorno (se detiene en diagnóstico). */
  private environmentClock = 0;
  private size = { width: 0, height: 0 };
  private flags: DirectorFlags = { debug: false, reducedMotion: false };
  /** Zona visible del lienzo en pantallas compactas (`null`: todo el lienzo, sin lente). */
  private safeArea: SafeArea | null = null;
  /** Lentes de vehículo y de robot para la zona visible, el rig, el acabado y el aspecto actuales. */
  private lenses: { readonly key: string; readonly vehicle: Lens; readonly robot: Lens } | null = null;
  /** Última lente aplicada a la cámara y el aspect con el que se aplicó. */
  private appliedLens: { readonly lens: Lens; readonly aspect: number } | null = null;
  /** Rig con su acabado para el que se calcularon las lentes. */
  private lensRuntime: FinishRuntime | null = null;
  private readonly lensCamera = new PerspectiveCamera();
  private readonly lensBox = new Box3();
  private readonly partLookup = (id: string): Object3D | undefined => this.parts.get(id);

  constructor(private readonly controller: TransformController) {
    this.sparkGeometry = new BufferGeometry();
    this.sparkGeometry.setAttribute("position", new BufferAttribute(this.sparks.positions, 3));
    this.prevFraming = framingFactor(controller.progress);
  }

  readonly registerPart = (id: string, group: Group | null): void => {
    if (group) this.parts.set(id, group);
    else this.parts.delete(id);
  };

  readonly setRigGroup = (group: Group | null): void => {
    this.rigGroup = group;
  };

  readonly setHeadLight = (light: PointLight | null): void => {
    this.headLight = light;
  };

  setFlags(flags: DirectorFlags): void {
    this.flags = flags;
    if (this.controls) this.controls.autoRotate = this.autoRotateAllowed();
  }

  /**
   * Zona del lienzo que dejan libre la barra inferior y la telemetría en
   * pantallas compactas. Con `null` (escritorio) la proyección es la del
   * diseño, sin lente.
   */
  setSafeArea(area: SafeArea | null): void {
    this.safeArea = area;
  }

  /**
   * Monta la órbita del usuario y los sucesos de la línea de tiempo. Devuelve
   * la función que los desmonta.
   */
  mount({ gl, camera }: RenderContext): () => void {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = ORBIT_LIMITS.dampingFactor;
    controls.enablePan = false;
    controls.minDistance = ORBIT_LIMITS.minDistance;
    controls.maxDistance = ORBIT_LIMITS.maxDistance;
    controls.minPolarAngle = ORBIT_LIMITS.minPolarAngle;
    controls.maxPolarAngle = ORBIT_LIMITS.maxPolarAngle;
    controls.autoRotateSpeed = ORBIT_LIMITS.autoRotateSpeed;
    controls.autoRotate = this.autoRotateAllowed();
    controls.target.set(...initialCamera().target);
    controls.update();
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const onStart = () => {
      controls.autoRotate = false;
      clearTimeout(resumeTimer);
    };
    const onEnd = () => {
      clearTimeout(resumeTimer);
      if (!this.autoRotateAllowed()) return;
      resumeTimer = setTimeout(() => {
        controls.autoRotate = this.autoRotateAllowed();
      }, ORBIT_LIMITS.autoRotateResumeMs);
    };
    controls.addEventListener("start", onStart);
    controls.addEventListener("end", onEnd);
    this.controls = controls;

    const off = this.controller.on({
      start: (target) => {
        this.cameraPath = null;
        this.epicCameraPending = target === 1 && !this.controller.reducedMotion;
        this.startEpicCamera(camera, controls);
      },
      complete: (target) => {
        // Si la ida empezó sin rig acoplado, la trayectoria se crea ahora si ya lo hay.
        if (target === 1) this.startEpicCamera(camera, controls);
        this.epicCameraPending = false;
        // La línea de tiempo termina entre dos fotogramas: con pocos fotogramas por segundo el
        // último dibujado puede quedar lejos de p = 1. La cámara épica termina siempre en su
        // pose final (contrapicado frontal), no donde la dejó ese fotograma.
        const path = this.cameraPath;
        if (path && target === 1) {
          const end = path(1);
          controls.target.set(...end.target);
          camera.position.set(...end.position);
          camera.lookAt(controls.target);
          this.prevFraming = framingFactor(1);
        }
        this.cameraPath = null;
        if (target === 1) this.lockIn();
        else this.land();
      },
      seek: () => {
        this.cameraPath = null;
        this.epicCameraPending = false;
      },
    });

    return () => {
      off();
      clearTimeout(resumeTimer);
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
      controls.dispose();
      this.controls = null;
      this.cameraPath = null;
      this.epicCameraPending = false;
    };
  }

  /**
   * Crea la trayectoria épica pendiente con la escala de encuadre del rig
   * acoplado (`Rig.cameraScale`). Sin rig no hay escala que usar: la
   * trayectoria espera al primer fotograma con rig en lugar de suponer la del
   * coche.
   */
  private startEpicCamera(camera: Camera, controls: OrbitControls): void {
    const rig = this.runtime?.rig;
    if (!this.epicCameraPending || !rig) return;
    this.epicCameraPending = false;
    this.cameraPath = createEpicCameraPath(
      { position: toVec3(camera.position), target: toVec3(controls.target) },
      EPIC_RHYTHM,
      rig.cameraScale,
    );
  }

  /**
   * Acopla un acabado: render, entorno, reflejos y postproceso. Devuelve la
   * función que los retira y libera (los materiales y geometrías del acabado
   * los libera `FinishRuntime.dispose`).
   */
  attach(runtime: FinishRuntime, { gl, scene, camera }: RenderContext, quality: QualityLevel): () => void {
    const { finish } = runtime;
    gl.toneMapping = finish.renderer.toneMapping;
    gl.toneMappingExposure = finish.renderer.exposure;
    gl.setClearColor(0x000000, 0);

    const env = finish.createEnvironment({ quality });
    scene.add(env.object);
    scene.fog = env.fog;
    scene.background = env.background;
    const unmountEnvironmentMap = mountEnvironmentMap(runtime, gl, scene);
    const pipeline = finish.effects.createPipeline?.({ renderer: gl, scene, camera, quality }) ?? null;

    this.runtime = runtime;
    this.environment = env;
    this.pipeline = pipeline;
    this.applySize(gl);
    // three.js compila el programa de un material la primera vez que dibuja un objeto con él.
    // Los objetos que solo entran en cuadro con la cámara épica (por ejemplo, el panel de luz
    // cenital del metálico) se compilarían a mitad de la ida y la pararían. Se compilan todos
    // ahora, al montar el acabado, estén o no en cuadro.
    gl.compile(scene, camera);
    warmUpRender(gl, scene, camera);

    return () => {
      if (this.runtime === runtime) {
        this.runtime = null;
        this.environment = null;
        this.pipeline = null;
      }
      pipeline?.dispose();
      unmountEnvironmentMap();
      scene.remove(env.object);
      if (scene.fog === env.fog) scene.fog = null;
      if (scene.background === env.background) scene.background = null;
      env.dispose();
    };
  }

  setSize(gl: WebGLRenderer, width: number, height: number): void {
    this.size = { width, height };
    this.applySize(gl);
  }

  /** Un fotograma completo. Devuelve el progreso dibujado. */
  frame({ gl, scene, camera }: RenderContext, delta: number, elapsed: number): number {
    const dt = Math.min(delta, MAX_FRAME_DT);
    const p = this.controller.progress;
    const runtime = this.runtime;
    // Estadísticas de dibujo del fotograma entero (todas las pasadas), para el diagnóstico.
    gl.info.autoReset = false;
    gl.info.reset();
    if (!runtime) {
      gl.render(scene, camera);
      return p;
    }

    // Antes de fijar las poses del fotograma: medir la lente mueve las piezas a sus poses de reposo.
    this.refreshLenses(runtime, camera);
    this.applyPoses(runtime, p);
    const bob = this.flags.debug ? 0 : Math.sin(elapsed * IDLE_BOB_SPEED) * IDLE_BOB_AMPLITUDE * smoothRange(0.85, 1, p);
    if (this.rigGroup) this.rigGroup.position.y = bob;
    this.updateEyes(runtime, p, bob);
    this.updateCamera(runtime, camera, p, dt);

    this.sparks.update(dt);
    this.sparkGeometry.getAttribute("position").needsUpdate = true;

    const envDt = this.flags.debug ? 0 : dt;
    this.environmentClock += envDt;
    const state = this.controller.getState();
    this.environment?.update?.({
      dt: envDt,
      elapsed: this.environmentClock,
      progress: p,
      state,
      reducedMotion: this.flags.reducedMotion,
      part: this.partLookup,
      partIds: runtime.partIds,
      anchors: runtime.anchors,
      materials: runtime.materials,
    });

    const pipeline = this.pipeline;
    const render = () => {
      if (pipeline) pipeline.render({ state, reducedMotion: this.flags.reducedMotion });
      else gl.render(scene, camera);
    };
    if (this.shake > 0) {
      const a = this.shake;
      const ox = (this.shakeRandom() - 0.5) * a;
      const oy = (this.shakeRandom() - 0.5) * a;
      const oz = (this.shakeRandom() - 0.5) * a;
      camera.position.x += ox;
      camera.position.y += oy;
      camera.position.z += oz;
      render();
      camera.position.x -= ox;
      camera.position.y -= oy;
      camera.position.z -= oz;
      this.shake = decayShake(a, dt);
    } else {
      render();
    }
    return p;
  }

  dispose(): void {
    this.sparkGeometry.dispose();
  }

  private readonly boundsBox = new Box3();
  private readonly boundsCorner = new Vector3();

  /**
   * Diagnóstico: caja del rig (todas sus mallas, sin la sacudida de cámara)
   * proyectada en el lienzo. `null` si todavía no hay rig.
   */
  rigScreenBounds(camera: Camera): ScreenBounds | null {
    const group = this.rigGroup;
    if (!group) return null;
    // Solo las mallas de las piezas: los ejes de diagnóstico no cuentan.
    const box = this.boundsBox.makeEmpty();
    group.updateWorldMatrix(true, true);
    group.traverse((object) => {
      if (object instanceof Mesh) box.expandByObject(object);
    });
    if (box.isEmpty()) return null;
    camera.updateMatrixWorld();
    let top = Infinity;
    let bottom = -Infinity;
    let left = Infinity;
    let right = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      const corner = this.boundsCorner.set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      corner.project(camera);
      const x = (corner.x + 1) / 2;
      const y = (1 - corner.y) / 2;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return { top, bottom, left, right };
  }

  /**
   * Diagnóstico: centro de la plataforma (el origen, sobre el eje de la órbita)
   * proyectado en el lienzo, en fracciones como `ScreenBounds`, con la lente y
   * sin la sacudida de cámara.
   */
  platformScreenPoint(camera: Camera): ScreenPoint {
    camera.updateMatrixWorld();
    const point = this.boundsCorner.set(0, 0, 0).project(camera);
    return { x: (point.x + 1) / 2, y: (1 - point.y) / 2 };
  }

  private applySize(gl: WebGLRenderer): void {
    const { width, height } = this.size;
    if (width <= 0 || height <= 0) return;
    this.pipeline?.setSize(width, height);
    this.environment?.setSize?.(width, height, gl.getPixelRatio());
  }

  private autoRotateAllowed(): boolean {
    return !this.flags.debug && !this.flags.reducedMotion;
  }

  private applyPoses(runtime: FinishRuntime, p: number): void {
    const easing = runtime.finish.easing;
    for (const part of runtime.rig.parts) {
      const group = this.parts.get(part.id);
      if (!group) continue;
      const pose = poseAt(part, p, easing);
      group.position.set(...pose.position);
      group.rotation.set(...pose.rotation);
      group.scale.setScalar(pose.scale);
    }
  }

  private updateEyes(runtime: FinishRuntime, p: number, bob: number): void {
    const level = smoothRange(0.9, 1, p);
    const eyes = runtime.eyes;
    if (eyes) eyes.material.emissiveIntensity = eyes.base * (EYES_OFF_LEVEL + (1 - EYES_OFF_LEVEL) * level);
    const head = this.parts.get(runtime.rig.headPartId);
    if (this.headLight && head) {
      // El color sigue a la zona Luces, que se cambia en vivo.
      this.headLight.color.copy(runtime.eyeColor);
      this.headLight.intensity = runtime.finish.effects.eyeLight * level;
      this.headLight.position.set(head.position.x, head.position.y + bob, head.position.z + EYE_LIGHT_FORWARD);
    }
  }

  /**
   * Recalcula las lentes de vehículo y de robot si ha cambiado algo de lo que
   * dependen (zona visible, rig o acabado, aspecto o campo de visión). Mide la
   * caja del rig en sus poses de reposo (`p = 0` y `p = 1`) y la proyecta desde
   * las cámaras de reposo (`lensCameraPoses`) con el campo de visión real.
   */
  private refreshLenses(runtime: FinishRuntime, camera: Camera): void {
    const safe = this.safeArea;
    if (!safe || !(camera instanceof PerspectiveCamera)) {
      this.lenses = null;
      return;
    }
    const fov = fieldOfView(runtime.finish.camera.fov, camera.aspect);
    const key = [runtime.rig.id, safe.top, safe.bottom, safe.side, camera.aspect, fov].map(String).join("|");
    if (this.lenses?.key === key && this.lensRuntime === runtime) return;
    const vehicleBox = this.measureRestBox(runtime, 0);
    const robotBox = vehicleBox ? this.measureRestBox(runtime, 1) : null;
    if (!vehicleBox || !robotBox) return;
    const epicEnd = createEpicCameraPath(initialCamera(), EPIC_RHYTHM, runtime.rig.cameraScale)(1);
    const poses = lensCameraPoses(epicEnd);
    const lensCamera = this.lensCamera;
    lensCamera.fov = fov;
    lensCamera.aspect = camera.aspect;
    lensCamera.near = camera.near;
    lensCamera.far = camera.far;
    lensCamera.zoom = 1;
    lensCamera.clearViewOffset();
    lensCamera.updateProjectionMatrix();
    const fit = (box: Box3, list: readonly OrbitPose[]): Lens => {
      const extents = unionExtents(list.map((pose) => this.projectBox(box, pose)));
      return extents ? fitLens(extents, safe) : NEUTRAL_LENS;
    };
    this.lenses = { key, vehicle: fit(vehicleBox, poses.vehicle), robot: fit(robotBox, poses.robot) };
    this.lensRuntime = runtime;
  }

  /** Caja del rig (todas sus mallas, sin balanceo) con las piezas en el progreso `p`. */
  private measureRestBox(runtime: FinishRuntime, p: number): Box3 | null {
    const group = this.rigGroup;
    if (!group || runtime.rig.parts.some((part) => !this.parts.has(part.id))) return null;
    const bob = group.position.y;
    group.position.y = 0;
    this.applyPoses(runtime, p);
    group.updateWorldMatrix(true, true);
    const box = new Box3();
    group.traverse((object) => {
      if (object instanceof Mesh) box.expandByObject(object);
    });
    group.position.y = bob;
    return box.isEmpty() ? null : box;
  }

  /** Extremos (NDC) de una caja vista desde una cámara de reposo, sin lente. */
  private projectBox(box: Box3, pose: OrbitPose): NdcExtents {
    const camera = this.lensCamera;
    camera.position.set(...pose.position);
    camera.lookAt(...pose.target);
    camera.updateMatrixWorld();
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i += 1) {
      const corner = this.boundsCorner.set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      corner.project(camera);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    return { minX, maxX, minY, maxY };
  }

  /**
   * Aplica a la cámara la lente del momento: la de vehículo en reposo, la de
   * robot al terminar y una mezcla durante la transformación, con el factor
   * `t` del encuadre (0 vehículo, 1 robot).
   */
  private applyLens(camera: PerspectiveCamera, t: number): void {
    const lenses = this.lenses;
    const lens = lenses ? mixLens(lenses.vehicle, lenses.robot, t) : NEUTRAL_LENS;
    const applied = this.appliedLens;
    if (
      applied &&
      applied.aspect === camera.aspect &&
      applied.lens.zoom === lens.zoom &&
      applied.lens.shift === lens.shift &&
      camera.zoom === lens.zoom
    ) {
      return;
    }
    this.appliedLens = { lens, aspect: camera.aspect };
    camera.zoom = lens.zoom;
    // `setViewOffset` fija `aspect = fullWidth / fullHeight`: el tamaño total se da en la
    // proporción del lienzo (ancho `aspect`, alto 1) para no deformar la imagen. Al
    // redimensionar, R3F cambia `aspect` y la lente se vuelve a aplicar con el nuevo. Sin
    // desplazamiento horizontal: el eje de la órbita queda en el centro del lienzo.
    if (lens.shift === 0) camera.clearViewOffset();
    else camera.setViewOffset(camera.aspect, 1, 0, lens.shift, camera.aspect, 1);
    camera.updateProjectionMatrix();
  }

  private updateCamera(runtime: FinishRuntime, camera: Camera, p: number, dt: number): void {
    if (camera instanceof PerspectiveCamera) {
      const fov = fieldOfView(runtime.finish.camera.fov, camera.aspect);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      // Con el deslizador de diagnóstico, siempre la lente de robot, como el encuadre: todas
      // las poses se ven con la misma proyección.
      this.applyLens(camera, this.controller.scrubbing ? 1 : framingFactor(p));
    }
    const controls = this.controls;
    if (!controls) return;
    const framing = framingFactor(p);
    this.startEpicCamera(camera, controls);
    const path = this.cameraPath;
    if (path) {
      const pose = path(p);
      controls.target.set(...pose.target);
      camera.position.set(...pose.position);
      camera.lookAt(controls.target);
      this.prevFraming = framing;
      return;
    }
    const sweep = runtime.finish.camera.sweep;
    if (this.controller.scrubbing) {
      // Diagnóstico: encuadre de robot fijo, sea cual sea el progreso. El robot
      // cabe entero y todas las poses se ven con la misma cámara (así las
      // capturas del deslizador solo difieren por las poses).
      const df = 1 - this.prevFraming;
      if (Math.abs(df) >= FRAMING_EPSILON) {
        this.applyFramingStep(camera, controls, df, sweep);
        this.prevFraming = 1;
      }
      this.scrubFramed = true;
    } else {
      if (this.scrubFramed) {
        // Al reanudar la animación tras el diagnóstico, el encuadre sigue desde aquí.
        this.prevFraming = framing;
        this.scrubFramed = false;
      }
      const df = framing - this.prevFraming;
      if (Math.abs(df) >= FRAMING_EPSILON) {
        this.prevFraming = framing;
        this.applyFramingStep(camera, controls, df, sweep);
      }
    }
    controls.update(dt);
  }

  private applyFramingStep(camera: Camera, controls: OrbitControls, df: number, sweep: number): void {
    const next = framingStep(
      { position: toVec3(camera.position), target: toVec3(controls.target) },
      df,
      this.controller.reducedMotion,
      sweep,
    );
    controls.target.set(...next.target);
    camera.position.set(...next.position);
  }

  private lockIn(): void {
    const runtime = this.runtime;
    if (!this.controller.reducedMotion) {
      this.shake = EPIC_RHYTHM.lockShake * (runtime?.finish.effects.shakeMultiplier ?? 1);
    }
    if (runtime) {
      for (const joint of runtime.rig.lockJoints) {
        this.sparks.emit(joint, EPIC_RHYTHM.lockSparks, runtime.finish.effects.sparks.speed);
      }
    }
    this.environment?.onLock?.();
  }

  private land(): void {
    if (!this.controller.reducedMotion) {
      this.shake = EPIC_RHYTHM.lockShake * LAND_SHAKE_FACTOR;
    }
  }
}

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
 * Es una clase sin React para que la escena pueda mutar objetos de three.js
 * sin pelear con las reglas de inmutabilidad de los hooks.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  MeshStandardMaterial,
  NormalBlending,
  PerspectiveCamera,
  PointsMaterial,
  SRGBColorSpace,
  type Camera,
  type Group,
  type Material,
  type PointLight,
  type Scene,
  type WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import { createSlotMaterials } from "@/lib/finishes";
import type { Finish, FinishEnvironment, RenderPipeline, ZoneColors } from "@/lib/finishes/types";
import { parkMiller, smoothRange, type Vec3 } from "@/lib/math";
import { createEpicCameraPath, decayShake, EPIC_RHYTHM, type OrbitPose } from "@/lib/rhythm/epic";
import { applyKit } from "@/lib/rigs/kit";
import { poseAt } from "@/lib/rigs/pose";
import type { ColorSlot, Rig } from "@/lib/rigs/types";
import { fieldOfView, framingFactor, framingStep, initialCamera, ORBIT_LIMITS } from "@/lib/scene/framing";
import { SparkSystem } from "@/lib/scene/sparks";
import { GeometryCache } from "@/lib/three/geometry";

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
const SPARK_TEXTURE_SIZE = 64;

export interface DirectorOptions {
  readonly finish: Finish;
  readonly colors: ZoneColors;
  readonly rig: Rig;
}

export interface DirectorFlags {
  /** Diagnóstico: sin giro automático ni balanceo, para poses estables. */
  readonly debug: boolean;
  readonly reducedMotion: boolean;
}

export interface RenderContext {
  readonly gl: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera;
}

function createSparkTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = SPARK_TEXTURE_SIZE;
  canvas.height = SPARK_TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (context) {
    const half = SPARK_TEXTURE_SIZE / 2;
    const gradient = context.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.35, "rgba(255,255,255,.8)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, SPARK_TEXTURE_SIZE, SPARK_TEXTURE_SIZE);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function toVec3(v: { x: number; y: number; z: number }): Vec3 {
  return [v.x, v.y, v.z];
}

export class SceneDirector {
  readonly finish: Finish;
  /** Rig con el kit decorativo del acabado aplicado. */
  readonly rig: Rig;
  readonly materials: Readonly<Record<ColorSlot, Material>>;
  readonly geometries: GeometryCache;
  readonly eyeColor: Color;
  readonly sparkGeometry: BufferGeometry;
  readonly sparkMaterial: PointsMaterial;

  private readonly sparks = new SparkSystem(parkMiller(SPARKS_SEED));
  private readonly shakeRandom = parkMiller(SHAKE_SEED);
  private readonly eyes: { readonly material: MeshStandardMaterial; readonly base: number } | null;
  private readonly parts = new Map<string, Group>();
  private rigGroup: Group | null = null;
  private headLight: PointLight | null = null;
  private controls: OrbitControls | null = null;
  private environment: FinishEnvironment | null = null;
  private pipeline: RenderPipeline | null = null;
  private cameraPath: ((p: number) => OrbitPose) | null = null;
  private prevFraming: number;
  /** El diagnóstico ha fijado el encuadre de robot. */
  private scrubFramed = false;
  private shake = 0;
  private flags: DirectorFlags = { debug: false, reducedMotion: false };

  constructor(
    private readonly controller: TransformController,
    options: DirectorOptions,
  ) {
    this.finish = options.finish;
    this.rig = applyKit(options.rig, options.finish.kits[options.rig.id] ?? []);
    this.materials = createSlotMaterials(options.finish, options.colors);
    this.geometries = new GeometryCache(options.finish.geometry);
    this.eyeColor = new Color(options.colors.lights);
    const eyesMaterial = this.materials.eyes;
    this.eyes =
      eyesMaterial instanceof MeshStandardMaterial
        ? { material: eyesMaterial, base: eyesMaterial.emissiveIntensity }
        : null;
    this.sparkGeometry = new BufferGeometry();
    this.sparkGeometry.setAttribute("position", new BufferAttribute(this.sparks.positions, 3));
    const sparkStyle = options.finish.effects.sparks;
    this.sparkMaterial = new PointsMaterial({
      size: sparkStyle.size,
      map: createSparkTexture(),
      color: new Color(sparkStyle.color),
      transparent: true,
      depthWrite: false,
      blending: sparkStyle.blending === "additive" ? AdditiveBlending : NormalBlending,
      toneMapped: false,
    });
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
   * Monta entorno, órbita, postproceso y sucesos de la línea de tiempo.
   * Devuelve la función que los desmonta.
   */
  mount({ gl, scene, camera }: RenderContext): () => void {
    const env = this.finish.createEnvironment();
    scene.add(env.object);
    scene.fog = env.fog;
    this.environment = env;

    this.pipeline = this.finish.effects.createPipeline?.({ renderer: gl, scene, camera }) ?? null;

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
        this.cameraPath =
          target === 1 && !this.controller.reducedMotion
            ? createEpicCameraPath({ position: toVec3(camera.position), target: toVec3(controls.target) })
            : null;
      },
      complete: (target) => {
        this.cameraPath = null;
        if (target === 1) this.lockIn();
        else this.land();
      },
      seek: () => {
        this.cameraPath = null;
      },
    });

    return () => {
      off();
      clearTimeout(resumeTimer);
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
      controls.dispose();
      this.controls = null;
      this.pipeline?.dispose();
      this.pipeline = null;
      scene.remove(env.object);
      scene.fog = null;
      env.dispose();
      this.environment = null;
      this.cameraPath = null;
    };
  }

  setSize(width: number, height: number): void {
    this.pipeline?.setSize(width, height);
  }

  /** Un fotograma completo. Devuelve el progreso dibujado. */
  frame({ gl, scene, camera }: RenderContext, delta: number, elapsed: number): number {
    const dt = Math.min(delta, MAX_FRAME_DT);
    const p = this.controller.progress;

    this.applyPoses(p);
    const bob = this.flags.debug ? 0 : Math.sin(elapsed * IDLE_BOB_SPEED) * IDLE_BOB_AMPLITUDE * smoothRange(0.85, 1, p);
    if (this.rigGroup) this.rigGroup.position.y = bob;
    this.updateEyes(p, bob);
    this.updateCamera(camera, p, dt);

    this.sparks.update(dt);
    this.sparkGeometry.getAttribute("position").needsUpdate = true;
    this.environment?.update?.({ dt, elapsed, progress: p, state: this.controller.getState() });

    const render = () => {
      if (this.pipeline) this.pipeline.render();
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
    for (const material of Object.values(this.materials)) material.dispose();
    this.geometries.dispose();
    this.sparkMaterial.map?.dispose();
    this.sparkMaterial.dispose();
    this.sparkGeometry.dispose();
  }

  private autoRotateAllowed(): boolean {
    return !this.flags.debug && !this.flags.reducedMotion;
  }

  private applyPoses(p: number): void {
    for (const part of this.rig.parts) {
      const group = this.parts.get(part.id);
      if (!group) continue;
      const pose = poseAt(part, p, this.finish.easing);
      group.position.set(...pose.position);
      group.rotation.set(...pose.rotation);
      group.scale.setScalar(pose.scale);
    }
  }

  private updateEyes(p: number, bob: number): void {
    const level = smoothRange(0.9, 1, p);
    if (this.eyes) {
      this.eyes.material.emissiveIntensity = this.eyes.base * (EYES_OFF_LEVEL + (1 - EYES_OFF_LEVEL) * level);
    }
    const head = this.parts.get(this.rig.headPartId);
    if (this.headLight && head) {
      this.headLight.intensity = this.finish.effects.eyeLight * level;
      this.headLight.position.set(head.position.x, head.position.y + bob, head.position.z + EYE_LIGHT_FORWARD);
    }
  }

  private updateCamera(camera: Camera, p: number, dt: number): void {
    if (camera instanceof PerspectiveCamera) {
      const fov = fieldOfView(this.finish.camera.fov, camera.aspect);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
    const controls = this.controls;
    if (!controls) return;
    const framing = framingFactor(p);
    const path = this.cameraPath;
    if (path) {
      const pose = path(p);
      controls.target.set(...pose.target);
      camera.position.set(...pose.position);
      camera.lookAt(controls.target);
      this.prevFraming = framing;
      return;
    }
    if (this.controller.scrubbing) {
      // Diagnóstico: encuadre de robot fijo, sea cual sea el progreso. El robot
      // cabe entero y todas las poses se ven con la misma cámara (así las
      // capturas del deslizador solo difieren por las poses).
      const df = 1 - this.prevFraming;
      if (Math.abs(df) >= FRAMING_EPSILON) {
        this.applyFramingStep(camera, controls, df);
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
        this.applyFramingStep(camera, controls, df);
      }
    }
    controls.update(dt);
  }

  private applyFramingStep(camera: Camera, controls: OrbitControls, df: number): void {
    const next = framingStep(
      { position: toVec3(camera.position), target: toVec3(controls.target) },
      df,
      this.controller.reducedMotion,
    );
    controls.target.set(...next.target);
    camera.position.set(...next.position);
  }

  private lockIn(): void {
    if (!this.controller.reducedMotion) {
      this.shake = EPIC_RHYTHM.lockShake * this.finish.effects.shakeMultiplier;
    }
    for (const joint of this.rig.lockJoints) {
      this.sparks.emit(joint, EPIC_RHYTHM.lockSparks, this.finish.effects.sparks.speed);
    }
  }

  private land(): void {
    if (!this.controller.reducedMotion) {
      this.shake = EPIC_RHYTHM.lockShake * LAND_SHAKE_FACTOR;
    }
  }
}

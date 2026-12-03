/**
 * Acabado «Infernal», trasladado de `docs/design/estilos/07-infernal.html`:
 * roca con grietas incandescentes, fuego en ruedas, manos y cabeza, brasas,
 * luz inferior que late y resplandor.
 */

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  FogExp2,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  RingGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import { power3InOut } from "@/lib/easing";
import { HALF_PI, parkMiller, type Vec3 } from "@/lib/math";
import { cone } from "@/lib/rigs/builders";
import type { PartShape } from "@/lib/rigs/types";
import { QUALITY_SETTINGS, scaledCount } from "@/lib/scene/quality";
import { isMoving } from "@/lib/transform/state";

import { FIRE_CAPACITY, FIRE_EMIT_RATE, FireSystem } from "./infernal-fire";
import { buildMaterialSet, ResourceTracker, tintBase, tintEmissive, tintGlow } from "./resources";
import { DEFAULT_SWEEP, FLOOR_ROTATION_X } from "./shared";
import { CRACKS_SEED_BODY, CRACKS_SEED_FLOOR, createPixelTexture, cracksTexturePixels } from "./textures";
import type { EnvironmentContext, EnvironmentFrame, Finish, FinishEnvironment, FinishRenderContext, RenderPipeline } from "./types";

const H = HALF_PI;
const BACKGROUND = "#0a0302";
/** Semilla del fuego (la referencia usa `Math.random()`). */
export const FIRE_SEED = 666;
/** Llamas por punto del anillo al encajar. */
const LOCK_FLAMES_PER_POINT = 6;
/** Escala inicial del tamaño de las partículas (se ajusta con el tamaño del lienzo). */
const FIRE_INITIAL_SCALE = 400;
/** Escala del tamaño de las partículas respecto a la altura del lienzo en píxeles. */
const FIRE_SCALE_PER_PIXEL = 0.9;

/** Punto de la cabeza (en sus coordenadas) del que sale el fuego. */
const HEAD_TOP: Vec3 = [0, 0.25, 0];

const FIRE_VERTEX_SHADER = /* glsl */ `
attribute float aLife; attribute float aSize; attribute float aKind; uniform float uScale; varying float vLife; varying float vKind;
void main(){ vLife = aLife; vKind = aKind; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
  float grow = aKind > 0.5 ? 1.0 : mix(1.6, 0.5, aLife); gl_PointSize = aLife <= 0.0 ? 0.0 : aSize * grow * uScale / -mv.z; }`;

const FIRE_FRAGMENT_SHADER = /* glsl */ `
varying float vLife; varying float vKind;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float soft = smoothstep(0.5, 0.0, r);
  float t = 1.0 - vLife; vec3 c;
  if (vKind > 0.5) { c = vec3(1.0, 0.62, 0.25) * 1.5; gl_FragColor = vec4(c * soft, soft * vLife); return; }
  c = mix(vec3(1.0, 0.95, 0.75), vec3(1.0, 0.45, 0.08), smoothstep(0.0, 0.35, t));
  c = mix(c, vec3(0.75, 0.08, 0.02), smoothstep(0.35, 0.7, t));
  c = mix(c, vec3(0.08, 0.04, 0.03), smoothstep(0.7, 1.0, t));
  float a = soft * smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.75, 1.0, t) * 0.7);
  gl_FragColor = vec4(c * 1.25 * a, a); }`;

/** Brillo de las grietas de la carrocería: late despacio con un parpadeo rápido. */
export function crackGlow(elapsed: number): number {
  return 1.0 + 0.3 * Math.sin(elapsed * 2.2) + 0.1 * Math.sin(elapsed * 11);
}

/** Intensidad de la luz inferior: late y crece al ser robot. */
export function underLightIntensity(elapsed: number, progress: number): number {
  return 30 + 10 * Math.sin(elapsed * 9) * Math.sin(elapsed * 3.3) + 30 * progress;
}

function worldPosition(frame: EnvironmentFrame, id: string, local: Vec3, scratch: Vector3): Vec3 | null {
  const part = frame.part(id);
  if (!part) return null;
  part.localToWorld(scratch.set(local[0], local[1], local[2]));
  return [scratch.x, scratch.y, scratch.z];
}

function createEnvironment({ quality }: EnvironmentContext): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-infernal";

  const under = new PointLight("#ff4a10", 40, 10, 2);
  under.position.set(0, 0.6, 0);
  root.add(under);

  // Suelo de roca con grietas incandescentes
  const floorTexture = resources.track(createPixelTexture(cracksTexturePixels(CRACKS_SEED_FLOOR), { repeat: [6, 6] }));
  const floor = new Mesh(
    resources.track(new PlaneGeometry(60, 60)),
    resources.track(
      new MeshStandardMaterial({
        color: "#1a1210",
        roughness: 0.95,
        emissive: "#ffffff",
        emissiveMap: floorTexture,
        emissiveIntensity: 0.9,
      }),
    ),
  );
  floor.rotation.x = FLOOR_ROTATION_X;
  floor.receiveShadow = true;
  root.add(floor);

  const ringMaterial = resources.track(
    new MeshBasicMaterial({ color: new Color("#ff5a1a").multiplyScalar(2.5), toneMapped: false, transparent: true }),
  );
  const ring = new Mesh(resources.track(new RingGeometry(3.25, 3.4, 128)), ringMaterial);
  ring.rotation.x = FLOOR_ROTATION_X;
  ring.position.y = 0.01;
  root.add(ring);

  // Fuego: partículas con rampa de color (blanco, naranja, rojo, humo)
  const fire = new FireSystem(
    parkMiller(FIRE_SEED),
    scaledCount(FIRE_CAPACITY, quality),
    FIRE_EMIT_RATE * QUALITY_SETTINGS[quality].particleScale,
  );
  const fireGeometry = resources.track(new BufferGeometry());
  const attributes = {
    position: new BufferAttribute(fire.positions, 3),
    aLife: new BufferAttribute(fire.life, 1),
    aSize: new BufferAttribute(fire.size, 1),
    aKind: new BufferAttribute(fire.kind, 1),
  };
  for (const [name, attribute] of Object.entries(attributes)) fireGeometry.setAttribute(name, attribute);
  const fireMaterial = resources.track(
    new ShaderMaterial({
      uniforms: { uScale: { value: FIRE_INITIAL_SCALE } },
      vertexShader: FIRE_VERTEX_SHADER,
      fragmentShader: FIRE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }),
  );
  const firePoints = new Points(fireGeometry, fireMaterial);
  firePoints.frustumCulled = false;
  root.add(firePoints);

  const lockFlames = scaledCount(LOCK_FLAMES_PER_POINT, quality);
  const scratch = new Vector3();

  return {
    object: root,
    fog: new FogExp2(BACKGROUND, 0.06),
    background: new Color(BACKGROUND),
    update(frame) {
      const { dt, elapsed, progress, state, materials, anchors } = frame;
      ringMaterial.opacity = 0.6 + 0.25 * Math.sin(elapsed * 2.3) + 0.15 * Math.sin(elapsed * 7.1);
      under.intensity = underLightIntensity(elapsed, progress);
      const body = materials.primary;
      if (body instanceof MeshStandardMaterial) body.emissiveIntensity = crackGlow(elapsed);
      floorTexture.offset.y = elapsed * 0.004;

      const at = (id: string, local: Vec3 = [0, 0, 0]) => worldPosition(frame, id, local, scratch);
      const present = (p: Vec3 | null): p is Vec3 => p !== null;
      const moving = isMoving(state);
      fire.update(dt, elapsed, progress, moving, {
        wheels: anchors.wheels.map((id) => at(id)).filter(present),
        hands: anchors.hands.map((id) => at(id)).filter(present),
        head: at(anchors.head, HEAD_TOP),
        parts: moving ? frame.partIds.map((id) => at(id)).filter(present) : [],
      });
      for (const attribute of Object.values(attributes)) attribute.needsUpdate = true;
    },
    onLock() {
      fire.burst(lockFlames);
    },
    setSize(_width, height, pixelRatio) {
      const uniform = fireMaterial.uniforms.uScale;
      if (uniform) uniform.value = height * pixelRatio * FIRE_SCALE_PER_PIXEL;
    },
    dispose: () => {
      under.dispose();
      resources.dispose();
    },
  };
}

/** Resplandor: resolución inicial, intensidad, radio y umbral (como la referencia). */
const BLOOM = { resolution: 256, strength: 0.5, radius: 0.45, threshold: 0.6 } as const;

function createInfernalPipeline({ renderer, scene, camera, quality }: FinishRenderContext): RenderPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(
    new Vector2(BLOOM.resolution, BLOOM.resolution),
    BLOOM.strength,
    BLOOM.radius,
    BLOOM.threshold,
  );
  composer.addPass(bloom);
  const output = new OutputPass();
  composer.addPass(output);
  const bloomScale = QUALITY_SETTINGS[quality].bloomResolutionScale;
  return {
    render() {
      composer.render();
    },
    setSize(width, height) {
      const ratio = renderer.getPixelRatio();
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      if (bloomScale < 1) bloom.setSize(width * ratio * bloomScale, height * ratio * bloomScale);
    },
    dispose() {
      for (const pass of [renderPass, bloom, output]) pass.dispose();
      composer.dispose();
    },
  };
}

function spikes(x: number, zs: readonly number[]): PartShape[] {
  return zs.map((z) => cone(0, 0.06, 0.24, { offset: [x, 0.04, z], rotation: [0, 0, -H], slot: "accent" }));
}

export const INFERNAL: Finish = {
  id: "infernal",
  name: "Infernal",
  shortName: "Infernal",
  defaultColors: { body: "#54403A", details: "#2A2426", accent: "#FF6A1A", lights: "#FF3A0A" },
  fixedSlotColors: { tire: "#0d0a0a", glass: "#2b0a06" },
  zoneEffects: {
    body: "Color de la roca de la carrocería (las grietas incandescentes se mantienen).",
    details: "Color del metal oscuro de los detalles.",
    accent: "Color del brillo de la lava (cuernos, púas, llantas y detalles de acento), sobre su base oscura.",
    lights: "Faros, pilotos y ojos (con su brillo y la luz de los ojos).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, (resources) => {
      // Grietas de la carrocería, compartidas por el juego de materiales.
      const cracks = resources.track(createPixelTexture(cracksTexturePixels(CRACKS_SEED_BODY), { repeat: [0.8, 0.8] }));
      return (slot, color) => {
        switch (slot) {
          case "glow":
          case "eyes":
            return tintGlow(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: slot === "eyes" ? 7 : 2.5 }));
          case "accent":
            // Lava: el color de acento brilla sobre una base oscura.
            return tintEmissive(
              new MeshStandardMaterial({ color: "#3a1206", emissive: color, emissiveIntensity: 1.6, roughness: 0.5 }),
            );
          case "primary":
            return tintBase(
              new MeshStandardMaterial({
                color,
                roughness: 0.78,
                metalness: 0.55,
                emissive: "#ffffff",
                emissiveMap: cracks,
                emissiveIntensity: 1.6,
              }),
            );
          case "tire":
            return tintBase(new MeshStandardMaterial({ color, roughness: 0.9, emissive: "#ff4a10", emissiveIntensity: 0.25 }));
          case "glass":
            return tintBase(
              new MeshStandardMaterial({ color, roughness: 0.15, metalness: 0.6, emissive: "#5a1000", emissiveIntensity: 0.6 }),
            );
          case "secondary":
            return tintBase(new MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.9 }));
        }
      };
    });
  },
  geometry: { bevel: 0.2, bevelSegments: 1, rounded: false, cylinderSegments: 18 },
  // Frenado suave: `power3.inOut` de GSAP.
  easing: power3InOut,
  renderer: { toneMapping: ACESFilmicToneMapping, exposure: 1.15, transparent: false },
  camera: { fov: 30, sweep: DEFAULT_SWEEP },
  background: "radial-gradient(90% 70% at 50% 75%, #3a0d05 0%, #140504 55%, #070202 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#ffb48a", groundColor: "#2a0a04", intensity: 1.2 },
    { kind: "directional", color: "#ffe2c8", intensity: 1.4, position: [2, 4, 9] },
    {
      kind: "directional",
      color: "#ffc8a0",
      intensity: 2.6,
      position: [-4, 9, 5],
      shadow: { mapSize: 2048, bias: -0.0005 },
    },
    { kind: "directional", color: "#ff2a00", intensity: 1.6, position: [3, 3, -7] },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 1,
    sparks: { color: "#ffb347", size: 0.08, speed: 4, blending: "additive" },
    eyeLight: 4,
    createPipeline: createInfernalPipeline,
  },
  overlays: {
    front: { background: "radial-gradient(120% 90% at 50% 110%, rgba(255,80,20,.18) 0%, transparent 55%)", blendMode: "normal" },
  },
  // Kit infernal: cuernos en la cabeza y púas en aletas y laterales.
  kits: {
    car: [
      {
        partId: "head",
        shapes: [
          cone(0, 0.07, 0.36, { offset: [0.2, 0.3, -0.02], rotation: [0, 0, -0.55], slot: "accent" }),
          cone(0, 0.07, 0.36, { offset: [-0.2, 0.3, -0.02], rotation: [0, 0, 0.55], slot: "accent" }),
        ],
      },
      { partId: "fender", shapes: spikes(0.2, [-0.35, 0, 0.35]) },
      { partId: "quarter", shapes: spikes(0.2, [-0.3, 0.3]) },
      { partId: "sillF", shapes: spikes(0.2, [0]) },
    ],
    // Moto: los mismos cuernos, púas en hombreras y muslos y una cresta de púas en el colín (la espalda del robot).
    bike: [
      {
        partId: "head",
        shapes: [
          cone(0, 0.07, 0.36, { offset: [0.2, 0.3, -0.02], rotation: [0, 0, -0.55], slot: "accent" }),
          cone(0, 0.07, 0.36, { offset: [-0.2, 0.3, -0.02], rotation: [0, 0, 0.55], slot: "accent" }),
        ],
      },
      { partId: "sideFairing", shapes: spikes(0.1, [-0.2, 0, 0.2]) },
      { partId: "lowerFairing", shapes: spikes(0.15, [-0.2, 0.2]) },
      {
        partId: "tail",
        shapes: [-0.2, 0, 0.2].map((z) => cone(0, 0.06, 0.22, { offset: [0, 0.24, z], slot: "accent" })),
      },
    ],
    // Camión: cuernos más gruesos, púas en hombreras y espinillas y una cresta de púas en la mochila.
    truck: [
      {
        partId: "head",
        shapes: [
          cone(0, 0.08, 0.4, { offset: [0.26, 0.34, -0.02], rotation: [0, 0, -0.55], slot: "accent" }),
          cone(0, 0.08, 0.4, { offset: [-0.26, 0.34, -0.02], rotation: [0, 0, 0.55], slot: "accent" }),
        ],
      },
      { partId: "boxF", shapes: spikes(0.58, [-0.45, 0, 0.45]) },
      { partId: "mudguard", shapes: spikes(0.48, [-0.35, 0.35]) },
      {
        partId: "boxR",
        shapes: [-0.5, 0, 0.5].map((z) => cone(0, 0.08, 0.3, { offset: [0, 1.12, z], slot: "accent" })),
      },
    ],
    // Caza: cuernos finos y púas en muslos y espinillas.
    jet: [
      {
        partId: "head",
        shapes: [
          cone(0, 0.05, 0.28, { offset: [0.16, 0.24, -0.04], rotation: [0, 0, -0.5], slot: "accent" }),
          cone(0, 0.05, 0.28, { offset: [-0.16, 0.24, -0.04], rotation: [0, 0, 0.5], slot: "accent" }),
        ],
      },
      { partId: "intake", shapes: spikes(0.22, [-0.2, 0.3]) },
      { partId: "nacelle", shapes: spikes(0.25, [-0.35, 0.35]) },
    ],
  },
  ui: { accent: "#FF5A1A", swatch: "#2A1D18" },
};

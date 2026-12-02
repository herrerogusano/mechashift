/**
 * Acabado «Neón sci-fi», trasladado de `docs/design/estilos/04-neon-sci-fi.html`:
 * chapa negra con aristas de luz, resplandor, rejilla infinita, anillo de
 * escaneo y estela al moverse.
 */

import {
  ACESFilmicToneMapping,
  Color,
  DoubleSide,
  FogExp2,
  GridHelper,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import { AfterimagePass } from "three/addons/postprocessing/AfterimagePass.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import { expoInOut } from "@/lib/easing";
import { QUALITY_SETTINGS } from "@/lib/scene/quality";
import { isMoving } from "@/lib/transform/state";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, DEFAULT_SPARK_SPEED, FLOOR_ROTATION_X } from "./shared";
import type { Finish, FinishEnvironment, FinishRenderContext, RenderPipeline } from "./types";

const BACKGROUND = "#03050c";
/** Altura que recorre el anillo de escaneo durante la transformación. */
const SCAN_TRAVEL = 4.6;

/** Altura del anillo de escaneo para un progreso. */
export function scanHeight(progress: number): number {
  return 0.1 + ((progress * SCAN_TRAVEL) % SCAN_TRAVEL);
}

function createEnvironment(): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-neon";

  const floor = new Mesh(
    resources.track(new PlaneGeometry(200, 200)),
    resources.track(new MeshStandardMaterial({ color: "#04060c", roughness: 0.25, metalness: 0.9 })),
  );
  floor.rotation.x = FLOOR_ROTATION_X;
  floor.receiveShadow = true;
  root.add(floor);

  const grid = new GridHelper(120, 120, "#1a6cff", "#0d2a66");
  resources.track(grid);
  grid.position.y = 0.002;
  const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const material of gridMaterials) {
    material.transparent = true;
    material.opacity = 0.55;
    material.toneMapped = false;
  }
  root.add(grid);

  const ringMaterial = resources.track(
    new MeshBasicMaterial({
      color: new Color("#19f0ff").multiplyScalar(2),
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      side: DoubleSide,
    }),
  );
  const ring = new Mesh(resources.track(new RingGeometry(3.2, 3.26, 128)), ringMaterial);
  ring.rotation.x = FLOOR_ROTATION_X;
  ring.position.y = 0.01;
  root.add(ring);

  // Anillo de escaneo que sube durante la transformación
  const scanMaterial = resources.track(
    new MeshBasicMaterial({ color: new Color("#ff3df2").multiplyScalar(3), toneMapped: false, transparent: true }),
  );
  const scan = new Mesh(resources.track(new TorusGeometry(1.9, 0.012, 6, 128)), scanMaterial);
  scan.rotation.x = Math.PI / 2;
  root.add(scan);

  return {
    object: root,
    fog: new FogExp2(BACKGROUND, 0.055),
    background: new Color(BACKGROUND),
    update({ elapsed, progress, state }) {
      grid.position.z = (elapsed * 0.6) % 1;
      const active = isMoving(state);
      scan.visible = active;
      scan.position.y = scanHeight(progress);
      scanMaterial.opacity = active ? 0.9 : 0;
      ringMaterial.opacity = 0.6 + 0.3 * Math.sin(elapsed * 3);
    },
    dispose: () => resources.dispose(),
  };
}

/** Intensidad de la estela mientras las piezas se mueven y ritmo con el que se acerca a ella. */
export const TRAIL_DAMP_ACTIVE = 0.8;
const TRAIL_FOLLOW = 0.1;

/** Resplandor: resolución inicial, intensidad, radio y umbral (como la referencia). */
const BLOOM = { resolution: 256, strength: 0.72, radius: 0.5, threshold: 0.2 } as const;

function createNeonPipeline({ renderer, scene, camera, quality }: FinishRenderContext): RenderPipeline {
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
  const trail = new AfterimagePass(0);
  composer.addPass(trail);
  const output = new OutputPass();
  composer.addPass(output);
  const bloomScale = QUALITY_SETTINGS[quality].bloomResolutionScale;
  return {
    render({ state }) {
      trail.damp += ((isMoving(state) ? TRAIL_DAMP_ACTIVE : 0) - trail.damp) * TRAIL_FOLLOW;
      composer.render();
    },
    setSize(width, height) {
      const ratio = renderer.getPixelRatio();
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      if (bloomScale < 1) bloom.setSize(width * ratio * bloomScale, height * ratio * bloomScale);
    },
    dispose() {
      for (const pass of [renderPass, bloom, trail, output]) pass.dispose();
      composer.dispose();
    },
  };
}

export const NEON: Finish = {
  id: "neon",
  name: "Neón sci-fi",
  shortName: "Neón",
  // Acento: color de las aristas de luz principales (#19f0ff en la referencia). Las piezas de
  // acento son chapa negra como la carrocería (en la referencia, mismo color que ella).
  defaultColors: { body: "#0B0E16", details: "#07080C", accent: "#19F0FF", lights: "#FF3DF2" },
  fixedSlotColors: { tire: "#050507", glass: "#0a1830" },
  slotZones: { accent: "body" },
  zoneEffects: {
    body: "Color de la chapa (carrocería y piezas de acento).",
    details: "Color de la chapa de los detalles.",
    accent: "Aristas de luz de la carrocería y los cristales.",
    lights: "Faros, pilotos, ojos y aristas de luz de las piezas de acento.",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, () => (slot, color) => {
      if (slot === "glow" || slot === "eyes") {
        return tintGlow(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: slot === "eyes" ? 6 : 3 }));
      }
      if (slot === "glass") {
        return tintBase(
          new MeshStandardMaterial({ color, emissive: "#0a3a66", emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.5 }),
        );
      }
      return tintBase(new MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.85 }));
    });
  },
  geometry: { bevel: 0.1, bevelSegments: 1, rounded: false, cylinderSegments: 24 },
  // Arranque y frenada muy bruscos: `expo.inOut` de GSAP.
  easing: expoInOut,
  renderer: { toneMapping: ACESFilmicToneMapping, exposure: 1.0, transparent: false },
  camera: { fov: 30, sweep: 0.5 },
  background: "radial-gradient(90% 70% at 50% 60%, #0b1430 0%, #04060f 60%, #020309 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#3050ff", groundColor: "#000000", intensity: 0.6 },
    {
      kind: "directional",
      color: "#9fd8ff",
      intensity: 1.6,
      position: [4, 9, 5],
      shadow: { mapSize: 2048, bias: -0.0005 },
    },
    { kind: "point", color: "#ff3df2", intensity: 18, distance: 14, decay: 2, position: [-4, 2.5, -3] },
    { kind: "point", color: "#19f0ff", intensity: 18, distance: 14, decay: 2, position: [4, 1.5, 4] },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 0.8,
    sparks: { color: "#ff3df2", size: 0.08, speed: DEFAULT_SPARK_SPEED, blending: "additive" },
    eyeLight: DEFAULT_EYE_LIGHT,
    edgeLines: {
      thresholdAngle: 30,
      opacity: 0.95,
      // Las aristas cian siguen a la zona Acento y las magenta a la zona Luces; las azules
      // de detalles y neumáticos son fijas (la zona Detalles ya tiñe su chapa).
      colors: {
        primary: { color: "#19f0ff", boost: 2.4, zone: "accent" },
        secondary: { color: "#3b4cff", boost: 1.2 },
        accent: { color: "#ff3df2", boost: 2.4, zone: "lights" },
        tire: { color: "#3b4cff", boost: 1.2 },
        glass: { color: "#19f0ff", boost: 2.4, zone: "accent" },
      },
    },
    createPipeline: createNeonPipeline,
  },
  overlays: {
    front: {
      background: "repeating-linear-gradient(0deg, rgba(255,255,255,.025) 0 1px, transparent 1px 3px)",
      blendMode: "screen",
    },
  },
  // Neón: sin piezas extra (ya se distingue por las aristas de luz), como la referencia.
  kits: { car: [], bike: [], truck: [], jet: [] },
  ui: { accent: "#19F0FF", swatch: "#FF3DF2" },
};

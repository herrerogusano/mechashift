/**
 * Acabado de referencia «Low-poly plano», trasladado de
 * `docs/design/estilos/01-low-poly-plano.html`: facetas visibles, colores
 * planos y luz de atardecer.
 */

import {
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Fog,
  Group,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  type BufferGeometry,
} from "three";

import { power2InOut } from "@/lib/easing";
import { HALF_PI, TAU, parkMiller, type Vec3 } from "@/lib/math";
import { box, prism3, pyramid } from "@/lib/rigs/builders";
import type { ColorSlot } from "@/lib/rigs/types";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_SWEEP } from "./shared";
import type { Finish, FinishEnvironment } from "./types";

const H = HALF_PI;

/** Semilla de la decoración del entorno (la misma que la referencia). */
export const SCENERY_SEED = 7;
const ROCK_COUNT = 9;
const HILL_COUNT = 11;
const HILL_RADIUS = 24;

export interface RockLayout {
  readonly radius: number;
  readonly position: Vec3;
  readonly rotation: Vec3;
}

export interface HillLayout {
  readonly radius: number;
  readonly height: number;
  readonly radialSegments: number;
  readonly position: Vec3;
  readonly rotationY: number;
}

/**
 * Disposición de rocas y colinas alrededor de la peana. Determinista: usa el
 * mismo generador con semilla y el mismo orden de llamadas que la referencia.
 */
export function lowPolyScenery(seed: number = SCENERY_SEED): {
  readonly rocks: readonly RockLayout[];
  readonly hills: readonly HillLayout[];
} {
  const rnd = parkMiller(seed);
  const rocks: RockLayout[] = [];
  for (let i = 0; i < ROCK_COUNT; i += 1) {
    const radius = 0.25 + rnd() * 0.35;
    const a = (i / ROCK_COUNT) * TAU + rnd() * 0.4;
    const x = Math.cos(a) * (5.6 + rnd());
    const z = Math.sin(a) * (5.6 + rnd());
    const rotation: Vec3 = [rnd() * 3, rnd() * 3, rnd() * 3];
    rocks.push({ radius, position: [x, 0, z], rotation });
  }
  const hills: HillLayout[] = [];
  for (let i = 0; i < HILL_COUNT; i += 1) {
    const height = 2 + rnd() * 4;
    const radius = 2.5 + rnd() * 2.5;
    const radialSegments = 5 + Math.floor(rnd() * 3);
    const a = (i / HILL_COUNT) * TAU;
    const rotationY = rnd() * 3;
    hills.push({
      radius,
      height,
      radialSegments,
      position: [Math.cos(a) * HILL_RADIUS, height / 2 - 1.2, Math.sin(a) * HILL_RADIUS],
      rotationY,
    });
  }
  return { rocks, hills };
}

function createEnvironment(): FinishEnvironment {
  const root = new Group();
  root.name = "entorno-low-poly";
  const resources = new ResourceTracker();
  const track = <G extends BufferGeometry>(g: G): G => resources.track(g);
  const flat = (color: string): MeshStandardMaterial =>
    resources.track(new MeshStandardMaterial({ color, roughness: 1, flatShading: true }));

  // Peana facetada
  const base = new Mesh(track(new CylinderGeometry(4.6, 4.9, 0.36, 9, 1)), flat("#f6dcc0"));
  base.position.y = -0.18;
  base.receiveShadow = true;
  root.add(base);
  const rim = new Mesh(track(new CylinderGeometry(4.95, 5.25, 0.3, 9, 1)), flat("#d99a83"));
  rim.position.y = -0.4;
  root.add(rim);

  // Rocas y colinas facetadas alrededor
  const rockMaterial = flat("#c98673");
  const hillMaterial = flat("#b97f8c");
  const { rocks, hills } = lowPolyScenery();
  for (const rock of rocks) {
    const m = new Mesh(track(new DodecahedronGeometry(rock.radius, 0)), rockMaterial);
    m.position.set(...rock.position);
    m.rotation.set(...rock.rotation);
    m.castShadow = true;
    root.add(m);
  }
  for (const hill of hills) {
    const m = new Mesh(track(new ConeGeometry(hill.radius, hill.height, hill.radialSegments, 1)), hillMaterial);
    m.position.set(...hill.position);
    m.rotation.y = hill.rotationY;
    root.add(m);
  }

  return {
    object: root,
    fog: new Fog("#f0a490", 18, 40),
    background: null,
    dispose: () => resources.dispose(),
  };
}

const EMISSIVE_INTENSITY: Readonly<Partial<Record<ColorSlot, number>>> = { glow: 1.2, eyes: 2.2 };

export const LOW_POLY_PLANO: Finish = {
  id: "low-poly-plano",
  name: "Low-poly plano",
  shortName: "Low-poly",
  defaultColors: { body: "#E4573D", details: "#33414F", accent: "#FFD166", lights: "#7AF0FF" },
  fixedSlotColors: { tire: "#262b33", glass: "#4e7390" },
  zoneEffects: {
    body: "Color mate de la carrocería.",
    details: "Color mate de los detalles (rejilla, paragolpes, torso).",
    accent: "Color mate del acento (llantas, aletas facetadas, cresta).",
    lights: "Faros, pilotos y ojos (con su brillo).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, () => (slot, color) => {
      const emissiveIntensity = EMISSIVE_INTENSITY[slot];
      if (emissiveIntensity !== undefined) {
        return tintGlow(
          new MeshStandardMaterial({ color, emissive: color, emissiveIntensity, flatShading: true, roughness: 0.6 }),
        );
      }
      return tintBase(
        new MeshStandardMaterial({ color, roughness: slot === "glass" ? 0.45 : 0.88, metalness: 0, flatShading: true }),
      );
    });
  },
  geometry: { bevel: 0.26, bevelSegments: 1, rounded: false, cylinderSegments: 6 },
  // Frenado suave: `power2.inOut` de GSAP.
  easing: power2InOut,
  renderer: { toneMapping: NeutralToneMapping, exposure: 1.05, transparent: true },
  camera: { fov: 30, sweep: DEFAULT_SWEEP },
  background: "linear-gradient(180deg, #ffc9a3 0%, #ffb08a 38%, #f59a8b 62%, #c98fa6 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#fff1e0", groundColor: "#b06f6a", intensity: 1.5 },
    {
      kind: "directional",
      color: "#fff0d8",
      intensity: 2.6,
      position: [6, 10, 5],
      shadow: {
        mapSize: 2048,
        camera: { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 },
        bias: -0.0005,
        normalBias: 0.02,
        radius: 3,
      },
    },
    { kind: "directional", color: "#ffd0c0", intensity: 0.7, position: [-6, 4, -4] },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 0.8,
    sparks: { color: "#fff2b3", size: 0.09, speed: 3.2, blending: "normal" },
    eyeLight: 1.5,
  },
  overlays: {},
  // Kit low-poly: alerón, toma de aire, aletas facetadas y cresta.
  kits: {
    car: [
      {
        partId: "trunk",
        shapes: [
          box(1.4, 0.05, 0.3, { offset: [0, 0.27, -0.22], rotation: [-0.12, 0, 0], slot: "primary" }),
          box(0.06, 0.22, 0.08, { offset: [0.5, 0.14, -0.2], slot: "secondary" }),
          box(0.06, 0.22, 0.08, { offset: [-0.5, 0.14, -0.2], slot: "secondary" }),
        ],
      },
      { partId: "hood", shapes: [prism3(0.2, 0.5, { offset: [0, 0.1, -0.18], rotation: [H, 0, 0], slot: "secondary" })] },
      { partId: "fender", shapes: [pyramid(0.13, 0.3, { offset: [0.15, 0, 0.35], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "quarter", shapes: [pyramid(0.13, 0.3, { offset: [0.15, 0, -0.3], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "head", shapes: [pyramid(0.1, 0.22, { offset: [0, 0.38, -0.12], slot: "accent" })] },
    ],
    // Moto: el mismo lenguaje (alerón con soportes, toma de aire facetada y facetas de acento).
    bike: [
      {
        partId: "tail",
        shapes: [
          box(0.56, 0.04, 0.2, { offset: [0, 0.26, -0.24], rotation: [-0.12, 0, 0], slot: "primary" }),
          box(0.04, 0.16, 0.06, { offset: [0.18, 0.17, -0.22], slot: "secondary" }),
          box(0.04, 0.16, 0.06, { offset: [-0.18, 0.17, -0.22], slot: "secondary" }),
        ],
      },
      { partId: "tank", shapes: [prism3(0.14, 0.4, { offset: [0, 0.27, 0.12], rotation: [H, 0, 0], slot: "secondary" })] },
      { partId: "sideFairing", shapes: [pyramid(0.1, 0.24, { offset: [0.1, 0, 0.12], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "lowerFairing", shapes: [pyramid(0.11, 0.26, { offset: [0.16, 0, 0.1], rotation: [0, 0, -H], slot: "accent" })] },
    ],
    // Camión: el mismo lenguaje (faldón facetado bajo el parachoques, facetas de acento en
    // hombreras, mochila y espinillas, y cresta en la cabeza).
    truck: [
      { partId: "bumper", shapes: [prism3(0.16, 1.8, { offset: [0, -0.2, 0.02], rotation: [0, 0, H], slot: "secondary" })] },
      { partId: "boxF", shapes: [pyramid(0.14, 0.3, { offset: [0.6, 0.1, 0.35], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "boxR", shapes: [pyramid(0.14, 0.3, { offset: [0.6, 0.1, -0.35], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "mudguard", shapes: [pyramid(0.11, 0.26, { offset: [0.5, 0, 0.3], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "head", shapes: [pyramid(0.1, 0.22, { offset: [0, 0.36, -0.14], slot: "accent" })] },
    ],
    // Caza: lomo facetado sobre el fuselaje central y facetas de acento en tomas y motores.
    jet: [
      { partId: "midBody", shapes: [prism3(0.16, 1.2, { offset: [0, 0.34, -0.1], rotation: [H, 0, 0], slot: "secondary" })] },
      { partId: "intake", shapes: [pyramid(0.1, 0.24, { offset: [0.23, -0.08, 0.2], rotation: [0, 0, -H], slot: "accent" })] },
      { partId: "nacelle", shapes: [pyramid(0.11, 0.26, { offset: [0.26, 0.05, -0.2], rotation: [0, 0, -H], slot: "accent" })] },
    ],
  },
  ui: { accent: "#E4573D", swatch: "#FFD166" },
};

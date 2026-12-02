/**
 * Acabado «Metálico pulido», trasladado de
 * `docs/design/estilos/02-metalico-pulido.html`: pintura de laca sobre metal,
 * cromados y reflejos de estudio; plató oscuro con luces de recorte y suelo
 * pulido.
 */

import {
  ACESFilmicToneMapping,
  CircleGeometry,
  DoubleSide,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
} from "three";

import { power4InOut } from "@/lib/easing";
import { HALF_PI, TAU } from "@/lib/math";
import { box, cylinder } from "@/lib/rigs/builders";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, DEFAULT_SPARK_SIZE, DEFAULT_SPARK_SPEED, DEFAULT_SWEEP, FLOOR_ROTATION_X } from "./shared";
import type { Finish, FinishEnvironment } from "./types";

const H = HALF_PI;

/** Opacidad del anillo de luz: base, pulso en vehículo y aumento al ser robot. */
export function metallicRingOpacity(elapsed: number, progress: number): number {
  return 0.35 + 0.25 * Math.sin(elapsed * 2) * (1 - progress) + 0.3 * progress;
}

function createEnvironment(): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-metalico";

  // Suelo pulido con reflejo suave del entorno
  const floor = new Mesh(
    resources.track(new CircleGeometry(9, 96)),
    resources.track(
      new MeshPhysicalMaterial({ color: "#0a0c10", metalness: 0.6, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    ),
  );
  floor.rotation.x = FLOOR_ROTATION_X;
  floor.receiveShadow = true;
  root.add(floor);

  // Anillo de luz bajo el vehículo
  const ringMaterial = resources.track(
    new MeshBasicMaterial({ color: "#9fc8ff", transparent: true, opacity: 0.55, toneMapped: false }),
  );
  const ring = new Mesh(resources.track(new RingGeometry(3.3, 3.36, 128)), ringMaterial);
  ring.rotation.x = FLOOR_ROTATION_X;
  ring.position.y = 0.003;
  root.add(ring);

  // Panel de luz (se ve en los reflejos)
  const soft = new Mesh(
    resources.track(new PlaneGeometry(8, 1.2)),
    resources.track(new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide })),
  );
  soft.position.set(0, 9, 0);
  soft.rotation.x = Math.PI / 2;
  root.add(soft);

  return {
    object: root,
    fog: new Fog("#07090d", 14, 28),
    background: null,
    update({ elapsed, progress }) {
      ringMaterial.opacity = metallicRingOpacity(elapsed, progress);
    },
    dispose: () => resources.dispose(),
  };
}

/** Radios de las llantas (cinco). */
const SPOKES = [0, 1, 2, 3, 4].map((k) =>
  box(0.03, 0.4, 0.05, { offset: [0.14, 0, 0], rotation: [(k * TAU) / 5, 0, 0], slot: "accent" }),
);

/**
 * Radios de las llantas de la moto, en las dos caras (sus ruedas son piezas
 * centrales y no se reflejan). `width` es la anchura del neumático.
 */
function bikeSpokes(width: number) {
  return [1, -1].flatMap((face) =>
    [0, 1, 2, 3, 4].map((k) =>
      box(0.03, 0.76, 0.05, { offset: [face * (width / 2 + 0.02), 0, 0], rotation: [(k * TAU) / 5, 0, 0], slot: "accent" }),
    ),
  );
}

/**
 * Radios de una rueda lateral de radio `radius` (camión): cinco, en la cara
 * exterior, a `face` unidades del centro de la pieza.
 */
function wheelSpokes(radius: number, face: number) {
  return [0, 1, 2, 3, 4].map((k) =>
    box(0.03, radius * 1.12, 0.05, { offset: [face, 0, 0], rotation: [(k * TAU) / 5, 0, 0], slot: "accent" }),
  );
}

export const METALICO_PULIDO: Finish = {
  id: "metalico-pulido",
  name: "Metálico pulido",
  shortName: "Metálico",
  defaultColors: { body: "#0F3FBF", details: "#2A2E35", accent: "#C9CFD8", lights: "#56C8FF" },
  fixedSlotColors: { tire: "#121316", glass: "#0b0f16" },
  zoneEffects: {
    body: "Color de la pintura metalizada con laca.",
    details: "Color del metal de los detalles.",
    accent: "Color de las molduras cromadas, radios y retrovisores.",
    lights: "Faros, pilotos y ojos (con su brillo).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, () => (slot, color) => {
      switch (slot) {
        case "primary":
          return tintBase(
            new MeshPhysicalMaterial({ color, metalness: 0.75, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 }),
          );
        case "secondary":
          return tintBase(new MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.32 }));
        case "accent":
          return tintBase(new MeshPhysicalMaterial({ color, metalness: 1, roughness: 0.14 }));
        case "glass":
          return tintBase(new MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.02, clearcoat: 1 }));
        case "tire":
          return tintBase(new MeshStandardMaterial({ color, roughness: 0.75 }));
        case "glow":
        case "eyes":
          return tintGlow(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: slot === "eyes" ? 3.5 : 2.2 }));
      }
    });
  },
  geometry: { bevel: 0.22, bevelSegments: 3, rounded: false, cylinderSegments: 40 },
  // Frenado preciso: `power4.inOut` de GSAP.
  easing: power4InOut,
  renderer: { toneMapping: ACESFilmicToneMapping, exposure: 1.0, transparent: true },
  camera: { fov: 28, sweep: DEFAULT_SWEEP },
  background: "radial-gradient(120% 80% at 50% 35%, #1d2330 0%, #0c0f15 55%, #050608 100%)",
  lights: [
    {
      kind: "spot",
      color: "#ffffff",
      intensity: 220,
      distance: 30,
      angle: 0.5,
      penumbra: 0.6,
      decay: 2,
      position: [5, 9, 6],
      shadow: { mapSize: 2048, bias: -0.0004, normalBias: 0.02 },
    },
    { kind: "directional", color: "#7fb0ff", intensity: 2.2, position: [-7, 4, -6] },
    { kind: "directional", color: "#ffd9b0", intensity: 1.4, position: [7, 3, -7] },
  ],
  environmentMap: { preset: "room", blur: 0.04, intensity: 1.3 },
  createEnvironment,
  effects: {
    shakeMultiplier: 0.6,
    sparks: { color: "#bfe1ff", size: DEFAULT_SPARK_SIZE, speed: DEFAULT_SPARK_SPEED, blending: "additive" },
    eyeLight: DEFAULT_EYE_LIGHT,
  },
  overlays: {},
  // Kit metálico: molduras cromadas, retrovisores, rejillas laterales, escapes y llantas de radios.
  kits: {
    car: [
      {
        partId: "door",
        shapes: [
          box(0.02, 0.03, 1.3, { offset: [0.055, -0.1, 0], slot: "accent" }),
          box(0.08, 0.08, 0.16, { offset: [0.1, 0.27, 0.62], slot: "primary" }),
          box(0.04, 0.03, 0.06, { offset: [0.06, 0.24, 0.62], slot: "accent" }),
        ],
      },
      {
        partId: "fender",
        shapes: [0, 1, 2].map((k) => box(0.02, 0.025, 0.28, { offset: [0.105, -0.05 + k * 0.05, 0.15], slot: "accent" })),
      },
      { partId: "quarter", shapes: [box(0.02, 0.03, 1.1, { offset: [0.105, 0.06, 0], slot: "accent" })] },
      { partId: "bumper", shapes: [cylinder(0.06, 0.14, { offset: [0.2, -0.07, -0.14], rotation: [H, 0, 0], slot: "accent" })] },
      { partId: "wheelF", shapes: SPOKES },
      { partId: "wheelR", shapes: SPOKES },
      {
        partId: "roof",
        shapes: [
          box(0.03, 0.03, 0.96, { offset: [0.7, 0.04, 0], slot: "accent" }),
          box(0.03, 0.03, 0.96, { offset: [-0.7, 0.04, 0], slot: "accent" }),
        ],
      },
    ],
    // Moto: radios cromados, molduras, rejillas, rieles en el depósito y boca del escape.
    bike: [
      { partId: "wheelF", shapes: bikeSpokes(0.28) },
      { partId: "wheelR", shapes: bikeSpokes(0.36) },
      {
        partId: "sideFairing",
        shapes: [
          box(0.02, 0.03, 0.56, { offset: [0.05, -0.12, 0], slot: "accent" }),
          ...[0, 1, 2].map((k) => box(0.02, 0.025, 0.2, { offset: [0.05, -0.04 + k * 0.05, 0.18], slot: "accent" })),
        ],
      },
      {
        partId: "lowerFairing",
        shapes: [0, 1, 2].map((k) => box(0.02, 0.025, 0.3, { offset: [0.08, -0.08 + k * 0.05, -0.12], slot: "accent" })),
      },
      {
        partId: "tank",
        shapes: [
          box(0.03, 0.03, 0.76, { offset: [0.3, 0.23, 0], slot: "accent" }),
          box(0.03, 0.03, 0.76, { offset: [-0.3, 0.23, 0], slot: "accent" }),
        ],
      },
      { partId: "exhaust", shapes: [cylinder(0.06, 0.12, { offset: [0, -0.42, 0], slot: "accent" })] },
    ],
    // Camión: radios cromados en las ruedas, molduras en puertas, cajas y parachoques, y
    // protector térmico cromado en los escapes.
    truck: [
      { partId: "wheelF", shapes: wheelSpokes(0.5, 0.2) },
      { partId: "wheelR", shapes: wheelSpokes(0.5, 0.34) },
      { partId: "door", shapes: [box(0.02, 0.03, 0.9, { offset: [0.05, -0.22, 0], slot: "accent" })] },
      { partId: "boxF", shapes: [box(0.04, 0.04, 1.6, { offset: [0.53, 0.93, 0], slot: "accent" })] },
      { partId: "boxR", shapes: [box(0.04, 0.04, 1.6, { offset: [0.53, 0.93, 0], slot: "accent" })] },
      { partId: "bumper", shapes: [box(1.8, 0.04, 0.03, { offset: [0, -0.08, 0.16], slot: "accent" })] },
      { partId: "exhaust", shapes: [cylinder(0.135, 0.5, { offset: [0, 0.48, 0], slot: "accent" })] },
    ],
    // Caza: labios cromados en las tomas, anillos en los motores y en las toberas, y riel en el lomo.
    jet: [
      {
        partId: "intake",
        shapes: [
          box(0.44, 0.04, 0.04, { offset: [0, 0.27, 0.59], slot: "accent" }),
          box(0.44, 0.04, 0.04, { offset: [0, -0.27, 0.59], slot: "accent" }),
        ],
      },
      {
        partId: "nacelle",
        shapes: [0.3, -0.25].map((z) => box(0.5, 0.6, 0.04, { offset: [0, 0, z], slot: "accent" })),
      },
      { partId: "nozzle", shapes: [cylinder(0.315, 0.05, { offset: [0, -0.18, 0], slot: "accent" })] },
      { partId: "spine", shapes: [box(0.03, 0.03, 1.1, { offset: [0, 0.29, 0], slot: "accent" })] },
    ],
  },
  ui: { accent: "#0F3FBF", swatch: "#C9CFD8" },
};

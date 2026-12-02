/**
 * Acabado «Mecha industrial», trasladado de
 * `docs/design/estilos/06-mecha-industrial.html`: chapa desgastada, rayas de
 * peligro, nave con foco cenital, cono de luz, polvo en suspensión y baliza
 * de aviso mientras se transforma.
 */

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
} from "three";

import { power4In } from "@/lib/easing";
import { HALF_PI, parkMiller, type Vec3 } from "@/lib/math";
import { box, cylinder } from "@/lib/rigs/builders";
import type { PartShape } from "@/lib/rigs/types";
import { scaledCount } from "@/lib/scene/quality";
import { isMoving } from "@/lib/transform/state";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, FLOOR_ROTATION_X } from "./shared";
import { concreteTexturePixels, createPixelTexture, plateTexturePixels } from "./textures";
import type { EnvironmentContext, Finish, FinishEnvironment } from "./types";

const H = HALF_PI;
const BACKGROUND = "#121311";

/** Partículas de polvo con calidad alta y semilla de su colocación (la referencia usa `Math.random()`). */
export const DUST_COUNT = 400;
export const DUST_SEED = 6060;

/** Posiciones del polvo en suspensión: una caja de 9 × 7 × 9 sobre el suelo. */
export function dustPositions(count: number, seed: number = DUST_SEED): Float32Array {
  const rnd = parkMiller(seed);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rnd() - 0.5) * 9;
    positions[i * 3 + 1] = rnd() * 7;
    positions[i * 3 + 2] = (rnd() - 0.5) * 9;
  }
  return positions;
}

/** Intensidad máxima de la baliza de aviso, frecuencia de parpadeo y velocidad de apagado. */
const WARN_INTENSITY = 30;
const WARN_BLINK = 9;
const WARN_FADE_PER_SECOND = 60;

/** Baliza: parpadea mientras las piezas se mueven y se apaga poco a poco al parar. */
export function warnIntensity(previous: number, elapsed: number, dt: number, moving: boolean): number {
  if (moving) return WARN_INTENSITY * (0.5 + 0.5 * Math.sign(Math.sin(elapsed * WARN_BLINK)));
  return Math.max(0, previous - dt * WARN_FADE_PER_SECOND);
}

function createEnvironment({ quality }: EnvironmentContext): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-industrial";

  const warn = new PointLight("#ff7a1a", 0, 9, 2);
  warn.position.set(3.5, 3.2, -2.5);
  root.add(warn);

  // Cono de luz volumétrico falso
  const cone = new Mesh(
    resources.track(new ConeGeometry(4.6, 11, 48, 1, true)),
    resources.track(
      new MeshBasicMaterial({
        color: "#ffe2b0",
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    ),
  );
  cone.position.set(1.5, 5.5, 3);
  cone.lookAt(0, 0, 0);
  cone.rotateX(-Math.PI / 2);
  root.add(cone);

  // Suelo de hormigón con marcas
  const floorTexture = resources.track(createPixelTexture(concreteTexturePixels(), { anisotropy: 8 }));
  const floor = new Mesh(
    resources.track(new PlaneGeometry(14, 14)),
    resources.track(new MeshStandardMaterial({ map: floorTexture, roughness: 0.92, metalness: 0.05 })),
  );
  floor.rotation.x = FLOOR_ROTATION_X;
  floor.receiveShadow = true;
  root.add(floor);
  const far = new Mesh(
    resources.track(new PlaneGeometry(200, 200)),
    resources.track(new MeshStandardMaterial({ color: "#2b2b29", roughness: 1 })),
  );
  far.rotation.x = FLOOR_ROTATION_X;
  far.position.y = -0.01;
  far.receiveShadow = true;
  root.add(far);

  // Polvo en suspensión
  const dustGeometry = resources.track(new BufferGeometry());
  dustGeometry.setAttribute("position", new BufferAttribute(dustPositions(scaledCount(DUST_COUNT, quality)), 3));
  const dust = new Points(
    dustGeometry,
    resources.track(new PointsMaterial({ color: "#ffe9c4", size: 0.025, transparent: true, opacity: 0.55, depthWrite: false })),
  );
  root.add(dust);

  return {
    object: root,
    fog: new Fog(BACKGROUND, 12, 30),
    background: new Color(BACKGROUND),
    update({ dt, elapsed, state }) {
      dust.rotation.y = elapsed * 0.02;
      dust.position.y = Math.sin(elapsed * 0.3) * 0.1;
      warn.intensity = warnIntensity(warn.intensity, elapsed, dt, isMoving(state));
    },
    dispose: () => {
      warn.dispose();
      resources.dispose();
    },
  };
}

/** Repetición de las texturas de chapa. */
const PLATE_REPEAT = [1.5, 1.5] as const;
const PLATE_ANISOTROPY = 4;

function rivets(x: number, points: readonly (readonly [number, number])[], rotation: Vec3): PartShape[] {
  return points.map(([y, z]) => cylinder(0.035, 0.03, { offset: [x, y, z], rotation, slot: "secondary" }));
}

const HOOD_RIVETS: readonly (readonly [number, number])[] = [
  [0.2, 0.42],
  [0.65, 0.42],
  [0.2, -0.42],
  [0.65, -0.42],
  [-0.2, 0.42],
  [-0.65, 0.42],
  [-0.2, -0.42],
  [-0.65, -0.42],
];

const PISTON: PartShape[] = [
  cylinder(0.07, 0.5, { offset: [0.15, 0, -0.18], rotation: [H, 0, 0], slot: "secondary" }),
  cylinder(0.035, 0.46, { offset: [0.15, 0, 0.26], rotation: [H, 0, 0], slot: "accent" }),
];

export const INDUSTRIAL: Finish = {
  id: "industrial",
  name: "Mecha industrial",
  shortName: "Industrial",
  // Acento: color de las rayas de peligro (#f2b705, el amarillo de la textura de la referencia,
  // que no teñía el acento: su `#d9d4c7` no llegaba a verse).
  defaultColors: { body: "#C8781E", details: "#3B3E42", accent: "#F2B705", lights: "#FF5A1F" },
  fixedSlotColors: { tire: "#1b1b1c", glass: "#1d2a2e" },
  zoneEffects: {
    body: "Color de la chapa desgastada de la carrocería.",
    details: "Color del metal desgastado de las placas de blindaje y los detalles.",
    accent: "Color de las rayas de peligro (las franjas oscuras se mantienen).",
    lights: "Faros, barra de focos, pilotos y ojos (con su brillo).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, (resources) => {
      const textureOptions = { repeat: PLATE_REPEAT, anisotropy: PLATE_ANISOTROPY } as const;
      // Desgaste compartido por carrocería y detalles, como la referencia.
      const grime = resources.track(createPixelTexture(plateTexturePixels("grime"), textureOptions));
      return (slot, color) => {
        switch (slot) {
          case "glow":
          case "eyes":
            return tintGlow(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: slot === "eyes" ? 4 : 1.6 }));
          case "accent": {
            // Rayas de peligro: franjas claras de la textura teñidas con el acento sobre franjas oscuras.
            const hazard = resources.track(createPixelTexture(plateTexturePixels("hazard"), textureOptions));
            return tintBase(new MeshStandardMaterial({ color, map: hazard, roughness: 0.7, metalness: 0.3 }));
          }
          case "secondary":
            return tintBase(new MeshStandardMaterial({ color, map: grime, roughness: 0.55, metalness: 0.85 }));
          case "glass":
            return tintBase(new MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.6 }));
          case "tire":
            return tintBase(new MeshStandardMaterial({ color, roughness: 0.95 }));
          case "primary":
            return tintBase(new MeshStandardMaterial({ color, map: grime, roughness: 0.62, metalness: 0.45 }));
        }
      };
    });
  },
  geometry: { bevel: 0.24, bevelSegments: 1, rounded: false, cylinderSegments: 14 },
  // Golpe pesado al final: `power4.in` de GSAP.
  easing: power4In,
  renderer: { toneMapping: ACESFilmicToneMapping, exposure: 1.05, transparent: false },
  camera: { fov: 30, sweep: 0.22 },
  background: "radial-gradient(80% 70% at 50% 25%, #2a2b2a 0%, #151614 60%, #0b0b0a 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#8a8f94", groundColor: "#1a1714", intensity: 0.55 },
    {
      kind: "spot",
      color: "#ffe7c2",
      intensity: 420,
      distance: 30,
      angle: 0.42,
      penumbra: 0.55,
      decay: 2,
      position: [1.5, 11, 3],
      shadow: { mapSize: 2048, bias: -0.0004, normalBias: 0.02 },
    },
    {
      kind: "spot",
      color: "#7fa7c9",
      intensity: 160,
      distance: 25,
      angle: 0.5,
      penumbra: 0.8,
      decay: 2,
      position: [-6, 7, -7],
    },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 1.5,
    sparks: { color: "#ffb347", size: 0.07, speed: 4.5, blending: "additive" },
    eyeLight: DEFAULT_EYE_LIGHT,
  },
  overlays: {},
  // Kit industrial: placas de blindaje con remaches, pistones hidráulicos, escapes y barra de focos.
  kits: {
    car: [
      {
        partId: "hood",
        shapes: [
          box(0.62, 0.05, 1.0, { offset: [0.42, 0.085, 0], slot: "secondary" }),
          box(0.62, 0.05, 1.0, { offset: [-0.42, 0.085, 0], slot: "secondary" }),
          ...HOOD_RIVETS.map(([x, z]) => cylinder(0.035, 0.03, { offset: [x, 0.12, z], slot: "glass" })),
        ],
      },
      {
        partId: "door",
        shapes: [
          box(0.05, 0.36, 1.12, { offset: [0.07, 0, 0], slot: "secondary" }),
          ...rivets(
            0.1,
            [
              [0.13, 0.48],
              [-0.13, 0.48],
              [0.13, -0.48],
              [-0.13, -0.48],
            ],
            [0, 0, H],
          ),
        ],
      },
      { partId: "sillF", shapes: PISTON },
      { partId: "sillR", shapes: PISTON },
      { partId: "bumper", shapes: [cylinder(0.07, 0.36, { offset: [0.22, -0.06, -0.2], rotation: [H, 0, 0], slot: "tire" })] },
      {
        partId: "roof",
        shapes: [
          box(1.2, 0.08, 0.1, { offset: [0, 0.12, 0.36], slot: "secondary" }),
          ...[-0.42, -0.14, 0.14, 0.42].map((x) => box(0.16, 0.09, 0.05, { offset: [x, 0.12, 0.42], slot: "glow" })),
        ],
      },
      {
        partId: "fender",
        shapes: rivets(
          0.11,
          [
            [0.06, 0.45],
            [0.06, -0.45],
          ],
          [0, 0, H],
        ),
      },
    ],
    // Moto: blindaje con remaches en depósito y carenado, pistones en la horquilla, barra de
    // focos en la cúpula, segundo tubo de escape y placas con rayas de peligro en los muslos.
    bike: [
      {
        partId: "tank",
        shapes: [
          box(0.3, 0.05, 0.72, { offset: [0.2, 0.245, 0], slot: "secondary" }),
          box(0.3, 0.05, 0.72, { offset: [-0.2, 0.245, 0], slot: "secondary" }),
          ...[0.2, -0.2].flatMap((x) =>
            [0.3, -0.3].map((z) => cylinder(0.035, 0.03, { offset: [x, 0.28, z], slot: "glass" })),
          ),
        ],
      },
      {
        partId: "sideFairing",
        shapes: [
          box(0.04, 0.34, 0.48, { offset: [0.06, 0, 0], slot: "secondary" }),
          ...rivets(
            0.09,
            [
              [0.13, 0.19],
              [-0.13, 0.19],
              [0.13, -0.19],
              [-0.13, -0.19],
            ],
            [0, 0, H],
          ),
        ],
      },
      {
        partId: "fork",
        shapes: [
          cylinder(0.05, 0.5, { offset: [0.13, 0.22, 0], slot: "secondary" }),
          cylinder(0.028, 0.4, { offset: [0.13, -0.22, 0], slot: "glass" }),
        ],
      },
      {
        partId: "cowl",
        shapes: [
          box(0.5, 0.08, 0.1, { offset: [0, 0.27, 0.06], slot: "secondary" }),
          ...[-0.15, 0, 0.15].map((x) => box(0.12, 0.08, 0.05, { offset: [x, 0.27, 0.12], slot: "glow" })),
        ],
      },
      { partId: "exhaust", shapes: [cylinder(0.05, 0.42, { offset: [0.12, 0.04, 0], slot: "tire" })] },
      {
        partId: "lowerFairing",
        shapes: [
          box(0.02, 0.2, 0.4, { offset: [0.08, -0.06, 0.1], slot: "accent" }),
          ...rivets(
            0.09,
            [
              [0.13, -0.3],
              [-0.13, -0.3],
            ],
            [0, 0, H],
          ),
        ],
      },
    ],
    // Camión: barra de focos sobre el deflector (en el robot, en el pecho), blindaje con remaches
    // en hombreras y puertas, rayas de peligro en el parachoques y un pistón en cada depósito.
    truck: [
      {
        partId: "cab",
        shapes: [
          box(1.2, 0.1, 0.12, { offset: [0, 1.24, -0.4], slot: "secondary" }),
          ...[-0.42, -0.14, 0.14, 0.42].map((x) => box(0.16, 0.12, 0.12, { offset: [x, 1.27, -0.33], slot: "glow" })),
        ],
      },
      {
        partId: "boxF",
        shapes: [
          box(0.05, 1.2, 1.3, { offset: [0.56, 0, 0], slot: "secondary" }),
          ...rivets(
            0.6,
            [
              [0.5, 0.55],
              [-0.5, 0.55],
              [0.5, -0.55],
              [-0.5, -0.55],
            ],
            [0, 0, H],
          ),
        ],
      },
      {
        partId: "door",
        shapes: [
          box(0.05, 0.8, 0.8, { offset: [0.07, -0.18, 0], slot: "secondary" }),
          ...rivets(
            0.1,
            [
              [0.15, 0.33],
              [0.15, -0.33],
              [-0.5, 0.33],
              [-0.5, -0.33],
            ],
            [0, 0, H],
          ),
        ],
      },
      { partId: "bumper", shapes: [box(1.9, 0.16, 0.02, { offset: [0, -0.06, 0.165], slot: "accent" })] },
      {
        partId: "tank",
        shapes: [
          cylinder(0.05, 0.5, { offset: [0.33, 0, -0.15], rotation: [H, 0, 0], slot: "secondary" }),
          cylinder(0.028, 0.4, { offset: [0.33, 0, 0.25], rotation: [H, 0, 0], slot: "glass" }),
        ],
      },
    ],
    // Caza: placa de blindaje remachada en las alas, focos junto a la cúpula (en el robot, en el
    // pecho), rayas de peligro en las tomas, pistones en las derivas y remaches en los motores.
    jet: [
      {
        partId: "wing",
        shapes: [
          box(0.6, 0.04, 0.8, { offset: [0.15, 0.06, 0.1], slot: "secondary" }),
          ...[-0.1, 0.4].flatMap((x) => [-0.25, 0.45].map((z) => cylinder(0.035, 0.03, { offset: [x, 0.09, z], slot: "glass" }))),
        ],
      },
      {
        partId: "cockpit",
        shapes: [
          box(0.76, 0.08, 0.1, { offset: [0, 0.33, 0.55], slot: "secondary" }),
          box(0.12, 0.07, 0.08, { offset: [0.3, 0.38, 0.58], slot: "glow" }),
          box(0.12, 0.07, 0.08, { offset: [-0.3, 0.38, 0.58], slot: "glow" }),
        ],
      },
      { partId: "intake", shapes: [box(0.02, 0.24, 0.7, { offset: [0.225, -0.1, -0.05], slot: "accent" })] },
      {
        partId: "fin",
        shapes: [
          cylinder(0.04, 0.6, { offset: [0.13, 0.05, -0.15], rotation: [H, 0, 0], slot: "secondary" }),
          cylinder(0.022, 0.5, { offset: [0.13, 0.05, 0.35], rotation: [H, 0, 0], slot: "glass" }),
        ],
      },
      {
        partId: "nacelle",
        shapes: rivets(
          0.25,
          [
            [0.15, 0.45],
            [0.15, -0.45],
            [-0.15, 0.45],
            [-0.15, -0.45],
          ],
          [0, 0, H],
        ),
      },
    ],
  },
  ui: { accent: "#C8781E", swatch: "#3B3E42" },
};

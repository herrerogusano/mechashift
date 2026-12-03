/**
 * Acabado «Juguete de plástico», trasladado de
 * `docs/design/estilos/05-juguete-plastico.html`: plástico brillante con
 * aristas redondeadas, mesa de juego y bloques de construcción alrededor.
 */

import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  ShadowMaterial,
  TorusGeometry,
} from "three";

import { elasticOut } from "@/lib/easing";
import { HALF_PI } from "@/lib/math";
import { cylinder } from "@/lib/rigs/builders";
import type { PartShape } from "@/lib/rigs/types";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, DEFAULT_SPARK_SPEED, DEFAULT_SWEEP, FLOOR_ROTATION_X } from "./shared";
import type { Finish, FinishEnvironment } from "./types";

const H = HALF_PI;

/** Colores de los bloques de construcción que rodean la mesa. */
export const BLOCK_COLORS = ["#ffc312", "#2ee6a6", "#ff4757", "#2f6fed", "#a55eea"] as const;
export const BLOCK_COUNT = 6;
const BLOCK_RADIUS = 5.6;
const STUDS_PER_BLOCK = 4;

function createEnvironment(): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-juguete";

  // Mesa de juego: disco con borde redondeado
  const top = new Mesh(
    resources.track(new CylinderGeometry(4.4, 4.4, 0.24, 96)),
    resources.track(new MeshPhysicalMaterial({ color: "#fffaf0", roughness: 0.5, clearcoat: 0.3 })),
  );
  top.position.y = -0.12;
  top.receiveShadow = true;
  root.add(top);
  const edge = new Mesh(
    resources.track(new TorusGeometry(4.4, 0.12, 16, 128)),
    resources.track(new MeshPhysicalMaterial({ color: "#2f6fed", roughness: 0.3, clearcoat: 1 })),
  );
  edge.rotation.x = Math.PI / 2;
  edge.position.y = -0.12;
  root.add(edge);
  const shadow = new Mesh(
    resources.track(new CircleGeometry(40, 64)),
    resources.track(new ShadowMaterial({ color: "#2a4a7a", opacity: 0.18 })),
  );
  shadow.rotation.x = FLOOR_ROTATION_X;
  shadow.position.y = -0.25;
  shadow.receiveShadow = true;
  root.add(shadow);

  // Bloques de construcción alrededor
  const studGeometry = resources.track(new CylinderGeometry(0.11, 0.11, 0.08, 24));
  const blockGeometry = resources.track(new BoxGeometry(0.9, 0.4, 0.45));
  for (let i = 0; i < BLOCK_COUNT; i += 1) {
    const a = 0.4 + i * 1.05;
    const group = new Group();
    const material = resources.track(
      new MeshPhysicalMaterial({ color: BLOCK_COLORS[i % BLOCK_COLORS.length], roughness: 0.3, clearcoat: 0.8 }),
    );
    const block = new Mesh(blockGeometry, material);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);
    for (let k = 0; k < STUDS_PER_BLOCK; k += 1) {
      const stud = new Mesh(studGeometry, material);
      stud.position.set(-0.33 + k * 0.22, 0.24, 0);
      stud.castShadow = true;
      group.add(stud);
    }
    group.position.set(Math.cos(a) * BLOCK_RADIUS, -0.05, Math.sin(a) * BLOCK_RADIUS);
    group.rotation.y = a * 2.3;
    root.add(group);
  }

  return { object: root, fog: null, background: null, dispose: () => resources.dispose() };
}

/** Tornillos a la vista en una pieza lateral. */
function screws(x: number, zs: readonly number[]): PartShape[] {
  return zs.map((z) => cylinder(0.05, 0.04, { offset: [x, 0, z], rotation: [0, 0, H], slot: "accent" }));
}

const ROOF_STUDS: PartShape[] = [-0.45, 0, 0.45].flatMap((x) =>
  [-0.25, 0.25].map((z) => cylinder(0.1, 0.09, { offset: [x, 0.08, z], slot: "primary" })),
);

const HOOD_STUDS: PartShape[] = (
  [
    [-0.5, 0.3],
    [0.5, 0.3],
    [-0.5, -0.3],
    [0.5, -0.3],
  ] as const
).map(([x, z]) => cylinder(0.09, 0.08, { offset: [x, 0.09, z], slot: "primary" }));

/** Ruedas grandes de juguete: escala de sus mallas y elevación del coche para que apoye en el suelo. */
export const TOY_WHEEL_SCALE = [1.28, 1.15, 1.28] as const;
export const TOY_WHEEL_LIFT = 0.1;

/**
 * Moto: ruedas más gruesas y algo mayores (sus ruedas ya son grandes; con el
 * aumento del coche chocarían con el colín y el guardabarros) y levantadas lo
 * justo para que apoyen; el guardabarros sube lo mismo.
 */
export const TOY_BIKE_WHEEL_SCALE = [1.1, 1.3, 1.1] as const;
export const TOY_BIKE_WHEEL_LIFT = 0.06;

/** Pivotes del depósito y del colín de la moto (como los del techo y el capó del coche). */
const TANK_STUDS: PartShape[] = [-0.18, 0.18].flatMap((x) =>
  [-0.22, 0.22].map((z) => cylinder(0.09, 0.08, { offset: [x, 0.26, z], slot: "primary" })),
);
const TAIL_STUDS: PartShape[] = [-0.15, 0.15].map((z) => cylinder(0.08, 0.08, { offset: [0, 0.18, z], slot: "primary" }));

/**
 * Camión: ruedas algo mayores y más anchas (las delanteras quedan bajo la
 * cabina avanzada) y levantadas lo justo para que apoyen: radio 0,5 × 1,1.
 */
export const TOY_TRUCK_WHEEL_SCALE = [1.1, 1.2, 1.1] as const;
export const TOY_TRUCK_WHEEL_LIFT = 0.05;

/** Pivotes sobre el medio techo de cada módulo de la caja (hombreras y mochila del robot). */
const BOX_STUDS: PartShape[] = [-0.25, 0.25].flatMap((x) =>
  [-0.5, 0, 0.5].map((z) => cylinder(0.1, 0.09, { offset: [x, 1.02, z], slot: "primary" })),
);

/**
 * Caza: ruedas del tren gordas de juguete. La escala afecta también a la pata,
 * que entra en el fuselaje; cada rueda sube lo que crece su radio para apoyar.
 */
export const TOY_JET_GEAR_SCALE = [1.25, 1.25, 1.25] as const;
export const TOY_JET_NOSE_GEAR_LIFT = 0.15 * 0.25;
export const TOY_JET_MAIN_GEAR_LIFT = 0.17 * 0.25;

/** Pivotes sobre el fuselaje central del caza (en el robot, la mochila). */
const MID_BODY_STUDS: PartShape[] = [-0.25, 0.25].flatMap((x) =>
  [-0.45, 0.45].map((z) => cylinder(0.09, 0.08, { offset: [x, 0.34, z], slot: "primary" })),
);

export const JUGUETE: Finish = {
  id: "juguete",
  name: "Juguete de plástico",
  shortName: "Juguete",
  defaultColors: { body: "#FF4757", details: "#2F6FED", accent: "#FFC312", lights: "#2EE6A6" },
  fixedSlotColors: { tire: "#2a2d34", glass: "#9fd8ff" },
  zoneEffects: {
    body: "Color del plástico brillante de la carrocería.",
    details: "Color del plástico de los detalles.",
    accent: "Color del plástico del acento (pivotes, tornillos, llantas).",
    lights: "Faros, pilotos y ojos (con su brillo).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, () => (slot, color) => {
      if (slot === "glow" || slot === "eyes") {
        return tintGlow(
          new MeshPhysicalMaterial({
            color,
            emissive: color,
            emissiveIntensity: slot === "eyes" ? 1.6 : 0.6,
            roughness: 0.25,
            clearcoat: 1,
          }),
        );
      }
      if (slot === "glass") {
        return tintBase(new MeshPhysicalMaterial({ color, roughness: 0.08, clearcoat: 1, transmission: 0, metalness: 0 }));
      }
      if (slot === "tire") return tintBase(new MeshPhysicalMaterial({ color, roughness: 0.6 }));
      return tintBase(
        new MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18, sheen: 0.2 }),
      );
    });
  },
  geometry: { bevel: 0, bevelSegments: 1, rounded: true, cylinderSegments: 32 },
  // Rebote de muelle: `elastic.out(1, 0.6)` de GSAP.
  easing: elasticOut(1, 0.6),
  renderer: { toneMapping: NeutralToneMapping, exposure: 1.0, transparent: true },
  camera: { fov: 30, sweep: DEFAULT_SWEEP },
  background: "linear-gradient(180deg, #bfe6ff 0%, #e3f4ff 55%, #fff6e6 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#ffffff", groundColor: "#ffe2c4", intensity: 1.2 },
    {
      kind: "directional",
      color: "#fff6ea",
      intensity: 2.2,
      position: [-4, 10, 6],
      shadow: {
        mapSize: 2048,
        camera: { left: -7, right: 7, top: 7, bottom: -7 },
        bias: -0.0005,
        normalBias: 0.02,
        radius: 6,
      },
    },
  ],
  environmentMap: { preset: "room", blur: 0.04, intensity: 0.55 },
  createEnvironment,
  effects: {
    shakeMultiplier: 0.6,
    sparks: { color: "#ffffff", size: 0.12, speed: DEFAULT_SPARK_SPEED, blending: "normal" },
    eyeLight: DEFAULT_EYE_LIGHT,
  },
  overlays: {},
  // Kit juguete: ruedas grandes, pivotes de bloque de construcción y tornillos a la vista.
  kits: {
    car: [
      { partId: "wheelF", scaleShapes: TOY_WHEEL_SCALE, vehicleOffset: [0, TOY_WHEEL_LIFT, 0] },
      { partId: "wheelR", scaleShapes: TOY_WHEEL_SCALE, vehicleOffset: [0, TOY_WHEEL_LIFT, 0] },
      { partId: "roof", shapes: ROOF_STUDS },
      { partId: "hood", shapes: HOOD_STUDS },
      { partId: "door", shapes: screws(0.06, [-0.55, 0.55]) },
      { partId: "fender", shapes: screws(0.11, [-0.45, 0.45]) },
      { partId: "quarter", shapes: screws(0.11, [-0.45, 0.45]) },
      { partId: "sillF", shapes: screws(0.11, [-0.3, 0.3]) },
      { partId: "sillR", shapes: screws(0.11, [-0.3, 0.3]) },
    ],
    // Moto: ruedas de juguete, pivotes (si se quitan, en los cuatro kits a la vez) y tornillos.
    bike: [
      { partId: "wheelF", scaleShapes: TOY_BIKE_WHEEL_SCALE, vehicleOffset: [0, TOY_BIKE_WHEEL_LIFT, 0] },
      { partId: "wheelR", scaleShapes: TOY_BIKE_WHEEL_SCALE, vehicleOffset: [0, TOY_BIKE_WHEEL_LIFT, 0] },
      { partId: "mudguard", vehicleOffset: [0, TOY_BIKE_WHEEL_LIFT, 0] },
      { partId: "tank", shapes: TANK_STUDS },
      { partId: "tail", shapes: TAIL_STUDS },
      { partId: "sideFairing", shapes: screws(0.05, [-0.2, 0.2]) },
      { partId: "lowerFairing", shapes: screws(0.08, [-0.25, 0.25]) },
      { partId: "swingarm", shapes: screws(0.07, [-0.25, 0.25]) },
    ],
    // Camión: ruedas de juguete, pivotes en la caja y tornillos en puertas y cajas de herramientas.
    truck: [
      { partId: "wheelF", scaleShapes: TOY_TRUCK_WHEEL_SCALE, vehicleOffset: [0, TOY_TRUCK_WHEEL_LIFT, 0] },
      { partId: "wheelR", scaleShapes: TOY_TRUCK_WHEEL_SCALE, vehicleOffset: [0, TOY_TRUCK_WHEEL_LIFT, 0] },
      { partId: "boxF", shapes: BOX_STUDS },
      { partId: "boxR", shapes: BOX_STUDS },
      { partId: "door", shapes: screws(0.06, [-0.3, 0.3]) },
      { partId: "toolbox", shapes: screws(0.4, [-0.3, 0.3]) },
    ],
    // Caza: tren de juguete, pivotes en el fuselaje central y tornillos en tomas y motores.
    jet: [
      { partId: "noseGear", scaleShapes: TOY_JET_GEAR_SCALE, vehicleOffset: [0, TOY_JET_NOSE_GEAR_LIFT, 0] },
      { partId: "mainGear", scaleShapes: TOY_JET_GEAR_SCALE, vehicleOffset: [0, TOY_JET_MAIN_GEAR_LIFT, 0] },
      { partId: "midBody", shapes: MID_BODY_STUDS },
      { partId: "intake", shapes: screws(0.22, [-0.3, 0.3]) },
      { partId: "nacelle", shapes: screws(0.25, [-0.4, 0.4]) },
    ],
  },
  ui: { accent: "#FF4757", swatch: "#2F6FED" },
};

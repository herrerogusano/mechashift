/**
 * Rig de la moto: deportiva carenada low-poly que se convierte en un robot
 * corredor, más alto y esbelto que el del coche.
 *
 * Mismo modelo de datos y mismas convenciones que el coche (`car.ts`): la moto
 * mira hacia +Z con el suelo en y = 0, las piezas laterales se definen para el
 * lado derecho (+X) y se reflejan, y cada pieza tiene pose de vehículo, pose de
 * robot y ventana temporal.
 *
 * Qué pieza va a dónde (vehículo → robot):
 * - Bloque motor → pelvis; chasis → cintura; depósito → pecho; colín → mochila;
 *   asiento → espalda; piloto trasero → hebilla del cinturón.
 * - Quilla (dos mitades) → pies; horquilla → espinillas; discos de freno →
 *   rodilleras; carenado inferior → muslos.
 * - Basculante → brazos; escapes → antebrazos; semimanillares → puños;
 *   carenado lateral → hombreras; retrovisores → aletas de los hombros.
 * - Cúpula con el faro → peto, con el faro en el centro del pecho.
 * - Rueda trasera → escudo del brazo derecho.
 * - Cabeza → oculta como cuadro de mandos detrás de la cúpula; sube, gira
 *   hacia delante y enciende los ojos en el tramo lento.
 * - Rueda delantera → aro detrás de la cabeza; parabrisas → cuello alto;
 *   guardabarros → cresta del casco. Las tres completan la cabeza en el
 *   tramo lento, con ella.
 *
 * El robot mide unas 4,4 unidades hasta la cresta, como el del coche, para
 * que el encuadre de robot y la trayectoria épica sean los mismos.
 */

import { HALF_PI, TAU } from "@/lib/math";

import { box, buildSideParts, centerPart, cone, cylinder, type PartInput } from "./builders";
import type { PartShape, Rig, RigPart } from "./types";

const H = HALF_PI;
const PI = Math.PI;

/** Ruedas: radio y anchura de cada una (la trasera es más ancha). */
const WHEEL_RADIUS = 0.6;
const FRONT_WHEEL_WIDTH = 0.28;
const REAR_WHEEL_WIDTH = 0.36;
/** Altura del eje de las ruedas en la moto. */
const AXLE_Y = WHEEL_RADIUS;
/** Posición longitudinal de los ejes delantero y trasero. */
const FRONT_AXLE_Z = 1.5;
const REAR_AXLE_Z = -1.32;

/** Inclinación de la horquilla (lanzamiento), en radianes. */
const FORK_RAKE = 0.38;
/** Distancia del centro de la horquilla a su anclaje en el eje delantero, a lo largo de la barra. */
const FORK_AXLE_OFFSET = 0.53;

/** Cúpula y faro: el faro va pegado a la cara frontal de la cúpula. */
const COWL_DEPTH = 0.3;
const HEADLIGHT_FORWARD = COWL_DEPTH / 2 + 0.05;
const COWL_TILT_VEHICLE = -0.35;
const COWL_TILT_ROBOT = -0.12;

/** Punto a `forward` unidades por delante (+Z local) de `center` con la pieza girada `tilt` en X. */
function inFront(center: readonly [number, number, number], tilt: number, forward: number): [number, number, number] {
  return [center[0], center[1] - forward * Math.sin(tilt), center[2] + forward * Math.cos(tilt)];
}

const COWL_VEHICLE = [0, 1.5, 1.56] as const;
const COWL_ROBOT = [0, 3.3, 0.26] as const;

function wheelShapes(width: number): PartShape[] {
  return [
    cylinder(WHEEL_RADIUS, width, { rotation: [0, 0, H], slot: "tire" }),
    cylinder(WHEEL_RADIUS * 0.66, width + 0.02, { rotation: [0, 0, H], slot: "accent" }),
    cylinder(WHEEL_RADIUS * 0.2, width + 0.08, { rotation: [0, 0, H], slot: "secondary" }),
  ];
}

/** Centro de la horquilla en la moto: su anclaje inferior queda en el eje delantero. */
const FORK_VEHICLE: [number, number, number] = [
  0.27,
  AXLE_Y + FORK_AXLE_OFFSET * Math.cos(FORK_RAKE),
  FRONT_AXLE_Z - FORK_AXLE_OFFSET * Math.sin(FORK_RAKE),
];

const CENTER_PARTS: readonly RigPart[] = [
  centerPart({
    id: "engine",
    slot: "secondary",
    shapes: [box(0.6, 0.5, 0.6), box(0.64, 0.18, 0.3, { offset: [0, 0.22, 0.18], slot: "accent" })],
    vehicle: { position: [0, 0.74, 0.02] },
    robot: { position: [0, 2.38, 0], rotation: [0, TAU, 0] },
    window: [0.06, 0.48],
    arc: [0, 0.4, 0.3],
  }),
  centerPart({
    id: "frame",
    slot: "secondary",
    shapes: [box(0.5, 0.16, 0.5), box(0.52, 0.05, 0.16, { offset: [0, 0.02, 0.2], slot: "accent" })],
    vehicle: { position: [0, 1.14, 0.5], rotation: [-0.45, 0, 0] },
    robot: { position: [0, 2.72, 0] },
    window: [0.12, 0.5],
    arc: [0, 0.5, 0.2],
  }),
  centerPart({
    id: "tank",
    slot: "primary",
    shapes: [box(0.74, 0.44, 0.84), box(0.18, 0.02, 0.76, { offset: [0, 0.23, 0], slot: "accent" })],
    vehicle: { position: [0, 1.42, 0.36], rotation: [-0.12, 0, 0] },
    robot: { position: [0, 3.24, 0], rotation: [H, 0, 0] },
    window: [0.18, 0.58],
    arc: [0, 0.9, -0.4],
  }),
  centerPart({
    id: "seat",
    slot: "secondary",
    shapes: [box(0.46, 0.14, 0.8), box(0.36, 0.04, 0.6, { offset: [0, 0.08, -0.04], slot: "tire" })],
    vehicle: { position: [0, 1.3, -0.42] },
    robot: { position: [0, 2.62, -0.28], rotation: [H, 0, 0] },
    window: [0.1, 0.46],
    arc: [0, 0.7, -0.6],
  }),
  centerPart({
    id: "tail",
    slot: "primary",
    shapes: [box(0.42, 0.28, 0.66), box(0.12, 0.02, 0.58, { offset: [0, 0.15, 0], slot: "accent" })],
    vehicle: { position: [0, 1.46, -1.08], rotation: [0.25, 0, 0] },
    robot: { position: [0, 3.3, -0.36], rotation: [-H, 0, 0] },
    window: [0.14, 0.54],
    arc: [0, 1.1, -0.5],
  }),
  centerPart({
    id: "taillight",
    slot: "glow",
    shapes: [box(0.34, 0.12, 0.05)],
    vehicle: { position: [0, 1.53, -1.42], rotation: [0.25, 0, 0] },
    robot: { position: [0, 2.6, 0.35] },
    window: [0.2, 0.56],
    arc: [0, 0.6, -0.4],
  }),
  centerPart({
    id: "cowl",
    slot: "primary",
    shapes: [box(0.56, 0.44, COWL_DEPTH), box(0.5, 0.32, 0.04, { offset: [0, 0, COWL_DEPTH / 2], slot: "secondary" })],
    vehicle: { position: COWL_VEHICLE, rotation: [COWL_TILT_VEHICLE, 0, 0] },
    robot: { position: COWL_ROBOT, rotation: [COWL_TILT_ROBOT, 0, 0] },
    window: [0.26, 0.62],
    arc: [0, 0.6, 0.5],
  }),
  centerPart({
    id: "headlight",
    slot: "glow",
    shapes: [box(0.42, 0.21, 0.06)],
    vehicle: { position: inFront(COWL_VEHICLE, COWL_TILT_VEHICLE, HEADLIGHT_FORWARD), rotation: [COWL_TILT_VEHICLE, 0, 0] },
    robot: { position: inFront(COWL_ROBOT, COWL_TILT_ROBOT, HEADLIGHT_FORWARD), rotation: [COWL_TILT_ROBOT, 0, 0] },
    window: [0.3, 0.64],
    arc: [0, 0.6, 0.5],
  }),
  centerPart({
    id: "wheelR",
    slot: "tire",
    shapes: wheelShapes(REAR_WHEEL_WIDTH),
    vehicle: { position: [0, AXLE_Y, REAR_AXLE_Z] },
    robot: { position: [0.99, 2.3, 0.04], rotation: [-TAU, 0, 0.1] },
    window: [0.06, 0.52],
    arc: [0.9, 1.1, 0.4],
  }),
  centerPart({
    id: "wheelF",
    slot: "tire",
    shapes: wheelShapes(FRONT_WHEEL_WIDTH),
    vehicle: { position: [0, AXLE_Y, FRONT_AXLE_Z] },
    robot: { position: [0, 3.96, -0.6], rotation: [-TAU, H, 0] },
    window: [0.46, 0.86],
    arc: [0, 1.5, -0.2],
  }),
  centerPart({
    id: "windscreen",
    slot: "glass",
    shapes: [box(0.42, 0.04, 0.36)],
    vehicle: { position: [0, 1.88, 1.49], rotation: [0.7, 0, 0] },
    robot: { position: [0, 3.72, -0.24], rotation: [H - 0.3, 0, 0] },
    window: [0.56, 0.84],
    arc: [0, 1.2, 0.3],
  }),
  centerPart({
    id: "mudguard",
    slot: "primary",
    shapes: [box(0.24, 0.05, 0.74), box(0.08, 0.02, 0.6, { offset: [0, 0.035, 0], slot: "accent" })],
    vehicle: { position: [0, 1.3, FRONT_AXLE_Z], rotation: [0.1, 0, 0] },
    robot: { position: [0, 4.28, -0.12], rotation: [0.2, 0, H] },
    window: [0.64, 0.9],
    arc: [0, 1.4, 0],
  }),
  centerPart({
    id: "head",
    slot: "primary",
    shapes: [
      box(0.42, 0.42, 0.46),
      // Ojos rasgados, con el extremo interior más bajo.
      box(0.15, 0.06, 0.05, { offset: [0.09, 0.04, 0.23], rotation: [0, 0, 0.28], slot: "eyes" }),
      box(0.15, 0.06, 0.05, { offset: [-0.09, 0.04, 0.23], rotation: [0, 0, -0.28], slot: "eyes" }),
      box(0.4, 0.06, 0.08, { offset: [0, 0.14, 0.21], slot: "secondary" }),
      box(0.3, 0.14, 0.06, { offset: [0, -0.13, 0.22], slot: "secondary" }),
      box(0.05, 0.22, 0.24, { offset: [0.225, -0.02, 0.02], slot: "accent" }),
      box(0.05, 0.22, 0.24, { offset: [-0.225, -0.02, 0.02], slot: "accent" }),
    ],
    // En la moto es el cuadro de mandos, mirando al piloto detrás de la cúpula.
    vehicle: { position: [0, 1.62, 1.06], rotation: [0.6, PI, 0], scale: 0.42 },
    robot: { position: [0, 3.97, 0.02] },
    window: [0.66, 0.9],
    arc: [0, 0.8, 0.3],
  }),
];

const SIDE_PARTS: readonly PartInput[] = [
  {
    // Horquilla invertida: barra gruesa arriba y fina abajo (en el robot, gemelo y tobillo).
    id: "fork",
    slot: "accent",
    shapes: [
      box(0.18, 0.66, 0.2, { offset: [0, 0.24, 0] }),
      box(0.11, 0.5, 0.11, { offset: [0, -0.3, 0], slot: "secondary" }),
      box(0.16, 0.08, 0.18, { offset: [0, 0.61, 0], slot: "primary" }),
      box(0.16, 0.12, 0.19, { offset: [0, -FORK_AXLE_OFFSET, 0], slot: "secondary" }),
    ],
    vehicle: { position: FORK_VEHICLE, rotation: [-FORK_RAKE, 0, 0] },
    robot: { position: [0.31, 0.86, 0.04], rotation: [0.05, 0, 0.06] },
    window: [0.14, 0.54],
    arc: [0.4, 0.4, 0],
  },
  {
    id: "disc",
    slot: "accent",
    shapes: [
      cylinder(0.27, 0.03, { rotation: [0, 0, H] }),
      cylinder(0.08, 0.05, { rotation: [0, 0, H], slot: "secondary" }),
    ],
    vehicle: { position: [0.17, AXLE_Y, FRONT_AXLE_Z] },
    robot: { position: [0.29, 1.5, 0.16], rotation: [0, H, 0], scale: 0.62 },
    window: [0.34, 0.62],
    arc: [0.5, 0.6, 0],
  },
  {
    id: "lowerFairing",
    slot: "primary",
    shapes: [
      box(0.14, 0.42, 0.76),
      box(0.14, 0.34, 0.66, { offset: [-0.13, 0, 0], slot: "secondary" }),
      box(0.03, 0.06, 0.5, { offset: [0.075, 0.08, 0.04], slot: "accent" }),
    ],
    vehicle: { position: [0.3, 0.76, 0.52], rotation: [-0.15, 0, 0] },
    robot: { position: [0.28, 1.88, 0.02], rotation: [H, 0.05, 0] },
    window: [0.1, 0.5],
    arc: [0.3, 0.6, 0],
  },
  {
    id: "sideFairing",
    slot: "primary",
    shapes: [
      box(0.08, 0.46, 0.62),
      box(0.03, 0.07, 0.5, { offset: [0.05, 0.08, 0], slot: "accent" }),
      box(0.2, 0.24, 0.3, { offset: [-0.14, -0.04, 0], slot: "secondary" }),
    ],
    vehicle: { position: [0.36, 1.22, 1.02], rotation: [-0.3, 0, 0] },
    robot: { position: [0.56, 3.62, 0], rotation: [0, 0, 1.0] },
    window: [0.32, 0.64],
    arc: [0.5, 0.8, 0],
  },
  {
    id: "swingarm",
    slot: "secondary",
    shapes: [
      box(0.14, 0.22, 0.9),
      box(0.04, 0.1, 0.6, { offset: [0.09, 0.02, 0], slot: "accent" }),
      cylinder(0.09, 0.16, { offset: [0, 0, -0.45], rotation: [0, 0, H] }),
    ],
    vehicle: { position: [0.24, 0.64, -0.78], rotation: [0.05, 0, 0] },
    robot: { position: [0.63, 3.04, 0], rotation: [-H, -0.07, 0] },
    window: [0.08, 0.5],
    arc: [0.4, 1.2, 0.2],
  },
  {
    id: "exhaust",
    slot: "secondary",
    shapes: [
      cylinder(0.11, 0.62),
      cylinder(0.115, 0.06, { offset: [0, 0.2, 0], slot: "accent" }),
      cone(0.11, 0.07, 0.08, { offset: [0, -0.35, 0], slot: "accent" }),
    ],
    vehicle: { position: [0.3, 1.04, -1.0], rotation: [H + 0.2, 0, 0] },
    robot: { position: [0.68, 2.3, 0.02], rotation: [0, 0, 0.1] },
    window: [0.16, 0.56],
    arc: [0.5, 0.9, 0.3],
  },
  {
    id: "grip",
    slot: "secondary",
    shapes: [
      box(0.17, 0.17, 0.19),
      box(0.26, 0.06, 0.06, { offset: [-0.2, 0, 0], slot: "accent" }),
      cylinder(0.055, 0.2, { offset: [0.17, 0, 0], rotation: [0, 0, H], slot: "tire" }),
      box(0.2, 0.025, 0.04, { offset: [0.13, 0, 0.1], slot: "accent" }),
    ],
    vehicle: { position: [0.4, 1.66, 1.1], rotation: [0, 0.15, 0] },
    robot: { position: [0.73, 1.8, 0.04], rotation: [0, 0, -H + 0.1] },
    window: [0.4, 0.66],
    arc: [0.3, 0.5, 0.3],
  },
  {
    id: "mirror",
    slot: "primary",
    shapes: [
      box(0.03, 0.2, 0.03, { offset: [0, -0.1, 0], slot: "secondary" }),
      box(0.2, 0.11, 0.05, { offset: [0.04, 0.03, 0] }),
      box(0.17, 0.08, 0.01, { offset: [0.04, 0.03, -0.03], slot: "glass" }),
    ],
    vehicle: { position: [0.38, 1.86, 1.38] },
    robot: { position: [0.6, 3.8, -0.06], rotation: [0, 0, -0.5] },
    window: [0.44, 0.66],
    arc: [0.4, 0.6, 0],
  },
  {
    id: "bellyPan",
    slot: "primary",
    shapes: [box(0.24, 0.14, 0.62), box(0.22, 0.1, 0.16, { offset: [0, -0.01, 0.36], slot: "secondary" })],
    vehicle: { position: [0.13, 0.34, 0.3] },
    robot: { position: [0.34, 0.08, 0.08], rotation: [0, 0.12, 0] },
    window: [0.04, 0.4],
    arc: [0.3, 0.3, 0],
  },
];

/**
 * Piezas que completan la cabeza en el tramo lento del ritmo épico (de 0,66
 * a 0,92): la cabeza con los ojos, la cresta, el cuello alto y el aro. El
 * resto del cuerpo está montado antes de 0,66.
 */
export const BIKE_HEAD_PART_IDS = ["head", "mudguard", "windscreen", "wheelF"] as const;

/**
 * Las poses de robot de arriba están escritas con las piernas largas; todo el
 * robot salvo los pies baja esta altura. Así las piernas quedan más cortas
 * respecto al torso y el tobillo (la abrazadera de la horquilla) entra en el
 * pie como en una bota, en lugar de quedar en el aire.
 */
export const BIKE_LEG_TRIM = 0.18;
const FOOT_BASE_ID = "bellyPan";

function trimLegs(part: RigPart): RigPart {
  if (part.baseId === FOOT_BASE_ID) return part;
  const [x, y, z] = part.robot.position;
  return { ...part, robot: { ...part.robot, position: [x, y - BIKE_LEG_TRIM, z] } };
}

/**
 * Articulaciones del robot que deben tocarse, de arriba abajo: cadera (motor →
 * muslo), rodilla (muslo → horquilla) y tobillo (horquilla → pie), en los dos
 * lados. Las comprueba `bike.test.ts` con las cajas de las piezas.
 */
export const BIKE_LEG_JOINTS: readonly (readonly [upper: string, lower: string, name: string])[] = (["R", "L"] as const).flatMap(
  (side) =>
    [
      ["engine", `lowerFairing${side}`, `cadera ${side}`],
      [`lowerFairing${side}`, `fork${side}`, `rodilla ${side}`],
      [`fork${side}`, `${FOOT_BASE_ID}${side}`, `tobillo ${side}`],
    ] as const,
);

export const BIKE_RIG: Rig = {
  id: "bike",
  parts: [...CENTER_PARTS, ...buildSideParts(SIDE_PARTS)].map(trimLegs),
  headPartId: "head",
  wheelPartIds: ["wheelF", "wheelR"],
  handPartIds: ["gripR", "gripL"],
  lockJoints: (
    [
      [0.6, 3.5, 0],
      [-0.6, 3.5, 0],
      [0.27, 2.2, 0],
      [-0.27, 2.2, 0],
      [0, 3.72, 0],
      [0.26, 1.5, 0.12],
      [-0.26, 1.5, 0.12],
    ] as const
  ).map(([x, y, z]) => [x, y - BIKE_LEG_TRIM, z] as const),
  // El robot de la moto mide como el del coche: el mismo encuadre épico.
  cameraScale: 1,
};

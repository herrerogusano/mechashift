/**
 * Rig del camión: camión rígido de cabina avanzada con caja de carga que se
 * convierte en el robot más pesado y ancho de los cuatro.
 *
 * Mismo modelo de datos y mismas convenciones que el coche y la moto: el camión
 * mira hacia +Z con el suelo en y = 0, las piezas laterales se definen para el
 * lado derecho (+X) y se reflejan, y cada pieza tiene pose de vehículo, pose de
 * robot y ventana temporal.
 *
 * Qué pieza va a dónde (vehículo → robot), en el orden en que se mueven:
 * - Piernas, primero: cajas de herramientas → pies; guardabarros traseros (con
 *   su relleno, oculto dentro de la caja) → espinillas; ruedas dobles traseras
 *   → pantorrillas; depósitos de combustible → muslos; mitades del parachoques
 *   trasero → rodilleras, con los pilotos encima.
 * - Caja de carga: los módulos traseros se levantan y forman la mochila,
 *   cerrada por las puertas traseras y la pared delantera de la caja.
 * - Tronco: pelvis (oculta en la caja); la cabina se vuelca hacia delante y es
 *   el pecho, con el techo (barras y trampilla) de frente; parachoques
 *   delantero → cinturón; mitades de la parrilla → grebas de las espinillas;
 *   faros → pecho; parabrisas → gorguera detrás de la cabeza.
 * - Brazos: brazos (ocultos en la caja); puertas de la cabina (con su relleno)
 *   → antebrazos, con el retrovisor de espolón en el codo; peldaños → puños;
 *   ruedas delanteras → articulaciones de los hombros; módulos delanteros de la
 *   caja → hombreras en arco, lo último del cuerpo en encajar.
 * - En el tramo lento: los escapes suben por detrás de la mochila y la cabeza
 *   (oculta en la caja) sube y enciende los ojos.
 *
 * Es el robot más alto (unas 4,85 unidades hasta la coronilla) y el más ancho
 * (unas 3,8 de hombrera a hombrera); `cameraScale` aleja un poco la cámara
 * épica para que quepa con el mismo margen que el coche.
 */

import { HALF_PI, TAU } from "@/lib/math";

import { box, buildSideParts, centerPart, cylinder, type PartInput } from "./builders";
import type { PartShape, Rig, RigPart } from "./types";

const H = HALF_PI;
const PI = Math.PI;

/** Ruedas: radio, anchura de la delantera y de cada neumático de las dobles traseras. */
const WHEEL_RADIUS = 0.5;
const FRONT_WHEEL_WIDTH = 0.36;
const REAR_TIRE_WIDTH = 0.3;
/** Separación de cada neumático de la rueda doble respecto al centro de la pieza. */
const DUAL_OFFSET = 0.17;
const FRONT_AXLE_Z = 2.05;
const REAR_AXLE_Z = -1.65;
const FRONT_TRACK_X = 0.84;
const REAR_TRACK_X = 0.72;

/** Cabina: anchura, altura, fondo y centro en el camión. */
const CAB_W = 2.0;
const CAB_H = 1.7;
const CAB_D = 1.45;
const CAB_VEHICLE: readonly [number, number, number] = [0, 1.9, 2.175];
const CAB_FRONT_Z = CAB_VEHICLE[2] + CAB_D / 2;

/** Caja de carga: dos módulos por lado (delantero y trasero) con forma de L (pared y medio techo). */
const MODULE_W = 1.05;
const MODULE_H = 1.75;
const MODULE_LEN = 1.7;
const BOX_FRONT_Z = 1.2;
const MODULE_Y = 1.1 + MODULE_H / 2;
const FRONT_MODULE_Z = BOX_FRONT_Z - MODULE_LEN / 2;
const REAR_MODULE_Z = FRONT_MODULE_Z - MODULE_LEN;
const BOX_REAR_Z = BOX_FRONT_Z - 2 * MODULE_LEN;
/** Escala de los módulos de la caja en el robot (hombreras y mochila, más compactas). */
const MODULE_ROBOT_SCALE = 0.82;

/** Robot: altura del centro del pecho (la cabina volcada) y separación lateral de los hombros. */
const CHEST_Y = 3.52;
const SHOULDER_X = 1.0 + (MODULE_W / 2 - 0.05) * MODULE_ROBOT_SCALE;
const SHOULDER_Y = 3.55;
/** Fondo de la espalda del pecho y de la mochila en el robot. */
const CHEST_BACK_Z = 0.05 - CAB_H / 2;
const PACK_Z = CHEST_BACK_Z - (MODULE_LEN / 2) * MODULE_ROBOT_SCALE;

function frontWheelShapes(): PartShape[] {
  return [
    cylinder(WHEEL_RADIUS, FRONT_WHEEL_WIDTH, { rotation: [0, 0, H], slot: "tire" }),
    cylinder(WHEEL_RADIUS * 0.6, FRONT_WHEEL_WIDTH + 0.02, { rotation: [0, 0, H], slot: "accent" }),
    cylinder(WHEEL_RADIUS * 0.22, FRONT_WHEEL_WIDTH + 0.08, { rotation: [0, 0, H], slot: "secondary" }),
  ];
}

/** Rueda doble: dos neumáticos con sus llantas y el cubo en el exterior. */
function dualWheelShapes(): PartShape[] {
  return [
    ...[DUAL_OFFSET, -DUAL_OFFSET].flatMap((x) => [
      cylinder(WHEEL_RADIUS, REAR_TIRE_WIDTH, { offset: [x, 0, 0], rotation: [0, 0, H], slot: "tire" }),
      cylinder(WHEEL_RADIUS * 0.6, REAR_TIRE_WIDTH + 0.02, { offset: [x, 0, 0], rotation: [0, 0, H], slot: "accent" }),
    ]),
    cylinder(WHEEL_RADIUS * 0.22, 0.12, { offset: [DUAL_OFFSET + 0.17, 0, 0], rotation: [0, 0, H], slot: "secondary" }),
  ];
}

/**
 * Módulo de la caja: pared exterior, medio techo y nervios de acento. Los
 * delanteros llevan además una pared interior (oculta en el centro de la caja)
 * que cierra la hombrera en arco.
 */
function moduleShapes(inner: boolean): PartShape[] {
  return [
    box(0.1, MODULE_H, MODULE_LEN, { offset: [MODULE_W / 2 - 0.05, 0, 0] }),
    box(MODULE_W, 0.1, MODULE_LEN, { offset: [0, MODULE_H / 2 + 0.05, 0] }),
    box(0.03, 0.08, MODULE_LEN - 0.12, { offset: [MODULE_W / 2 + 0.01, 0.45, 0], slot: "accent" }),
    box(0.03, 0.08, MODULE_LEN - 0.12, { offset: [MODULE_W / 2 + 0.01, -0.45, 0], slot: "accent" }),
    ...(inner
      ? [
          box(0.08, MODULE_H - 0.2, MODULE_LEN - 0.1, { offset: [-MODULE_W / 2 + 0.06, 0.1, 0], slot: "secondary" }),
          box(MODULE_W - 0.12, MODULE_H - 0.1, 0.08, { offset: [0, 0.05, MODULE_LEN / 2 - 0.06] }),
          box(MODULE_W - 0.3, 0.1, 0.03, { offset: [0, 0.45, MODULE_LEN / 2 - 0.01], slot: "accent" }),
        ]
      : []),
  ];
}

const CENTER_PARTS: readonly RigPart[] = [
  centerPart({
    // Cabina: en el robot, volcada 90° hacia delante; el techo es el frente del pecho.
    id: "cab",
    slot: "primary",
    shapes: [
      box(CAB_W, CAB_H, CAB_D),
      box(0.08, 0.06, CAB_D - 0.35, { offset: [0.72, CAB_H / 2 + 0.03, -0.05], slot: "accent" }),
      box(0.08, 0.06, CAB_D - 0.35, { offset: [-0.72, CAB_H / 2 + 0.03, -0.05], slot: "accent" }),
      // Deflector de aire del techo; en el robot, la placa en ángulo del pecho.
      box(1.3, 0.08, 0.8, { offset: [0, CAB_H / 2 + 0.2, -0.05], rotation: [0.42, 0, 0] }),
      box(1.3, 0.3, 0.06, { offset: [0, CAB_H / 2 + 0.17, -0.42], slot: "secondary" }),
      box(1.9, 0.1, 0.22, { offset: [0, CAB_H / 2 - 0.05, CAB_D / 2 + 0.09], slot: "secondary" }),
    ],
    vehicle: { position: CAB_VEHICLE },
    robot: { position: [0, CHEST_Y, 0.05], rotation: [H, 0, 0] },
    window: [0.18, 0.58],
    arc: [0, 1.3, 0.9],
  }),
  centerPart({
    id: "windshield",
    slot: "glass",
    shapes: [box(1.84, 0.78, 0.05)],
    vehicle: { position: [0, 2.28, CAB_FRONT_Z + 0.03] },
    robot: { position: [0, 4.42, PACK_Z - 0.15], rotation: [-H + 0.45, 0, 0], scale: 0.85 },
    window: [0.24, 0.6],
    arc: [0, 1.6, 0.4],
  }),
  centerPart({
    id: "bumper",
    slot: "secondary",
    shapes: [box(2.1, 0.34, 0.3), box(1.7, 0.06, 0.04, { offset: [0, 0.07, 0.16], slot: "accent" })],
    vehicle: { position: [0, 0.72, 3.0] },
    robot: { position: [0, 2.78, 0.6] },
    window: [0.3, 0.56],
    arc: [0, 1.0, 0.6],
  }),
  centerPart({
    id: "pelvis",
    slot: "secondary",
    shapes: [box(1.4, 0.55, 0.9), box(0.9, 0.3, 0.06, { offset: [0, -0.05, 0.46], slot: "accent" })],
    vehicle: { position: [0, 1.6, -0.4] },
    robot: { position: [0, 2.6, 0] },
    window: [0.1, 0.42],
    arc: [0, 0.6, 0],
  }),
  centerPart({
    id: "boxFront",
    slot: "secondary",
    shapes: [box(2.1, MODULE_H, 0.08)],
    vehicle: { position: [0, MODULE_Y, BOX_FRONT_Z + 0.04] },
    robot: { position: [0, SHOULDER_Y, CHEST_BACK_Z - 0.02], scale: MODULE_ROBOT_SCALE },
    window: [0.12, 0.44],
    arc: [0, 1.2, 0],
  }),
  centerPart({
    id: "boxRear",
    slot: "primary",
    shapes: [
      box(2.1, MODULE_H + 0.1, 0.08),
      box(0.04, MODULE_H - 0.1, 0.04, { offset: [0, 0, -0.06], slot: "secondary" }),
      box(0.06, 0.5, 0.06, { offset: [0.2, -0.1, -0.06], slot: "accent" }),
      box(0.06, 0.5, 0.06, { offset: [-0.2, -0.1, -0.06], slot: "accent" }),
    ],
    vehicle: { position: [0, MODULE_Y + 0.05, BOX_REAR_Z - 0.04] },
    robot: {
      position: [0, SHOULDER_Y + 0.04, PACK_Z - (MODULE_LEN / 2) * MODULE_ROBOT_SCALE - 0.04],
      scale: MODULE_ROBOT_SCALE,
    },
    window: [0.06, 0.42],
    arc: [0, 1.6, -0.6],
  }),
  centerPart({
    id: "head",
    slot: "primary",
    shapes: [
      box(0.62, 0.48, 0.56),
      // Visera ancha con los ojos y mandíbula pesada.
      box(0.5, 0.08, 0.05, { offset: [0, 0.05, 0.285], slot: "eyes" }),
      box(0.66, 0.08, 0.1, { offset: [0, 0.16, 0.25], slot: "secondary" }),
      box(0.5, 0.16, 0.08, { offset: [0, -0.14, 0.26], slot: "secondary" }),
      box(0.08, 0.3, 0.4, { offset: [0.34, -0.04, 0], slot: "accent" }),
      box(0.08, 0.3, 0.4, { offset: [-0.34, -0.04, 0], slot: "accent" }),
      // Tres pilotos de gálibo en lo alto, como los del techo de un camión.
      box(0.1, 0.06, 0.08, { offset: [-0.18, 0.27, 0.16], slot: "accent" }),
      box(0.1, 0.06, 0.08, { offset: [0, 0.27, 0.16], slot: "accent" }),
      box(0.1, 0.06, 0.08, { offset: [0.18, 0.27, 0.16], slot: "accent" }),
    ],
    vehicle: { position: [0, 1.8, 0.4], scale: 0.5 },
    robot: { position: [0, 4.49, 0.12], scale: 1.1 },
    window: [0.66, 0.9],
    arc: [0, 1.4, 0.4],
  }),
];

const SIDE_PARTS: readonly PartInput[] = [
  {
    id: "headlight",
    slot: "glow",
    shapes: [box(0.26, 0.18, 0.06), box(0.3, 0.22, 0.03, { offset: [0, 0, -0.03], slot: "secondary" })],
    vehicle: { position: [0.84, 1.28, CAB_FRONT_Z + 0.03] },
    robot: { position: [0.66, CHEST_Y - 0.55, 0.97] },
    window: [0.34, 0.62],
    arc: [0.5, 0.8, 0.4],
  },
  {
    id: "taillight",
    slot: "glow",
    shapes: [box(0.3, 0.12, 0.05)],
    vehicle: { position: [0.82, 1.24, BOX_REAR_Z - 0.1] },
    robot: { position: [0.58, 1.62, 0.66] },
    window: [0.2, 0.5],
    arc: [0.4, 0.8, 0.4],
  },
  {
    // Rejilla de la parrilla, en dos mitades; en el robot, grebas de las espinillas.
    id: "grille",
    slot: "secondary",
    shapes: [
      box(0.7, 0.62, 0.1),
      ...[-0.21, -0.07, 0.07, 0.21].map((y) => box(0.6, 0.05, 0.04, { offset: [0, y, 0.06], slot: "accent" })),
    ],
    vehicle: { position: [0.36, 1.42, CAB_FRONT_Z + 0.05] },
    robot: { position: [0.58, 1.02, 0.5] },
    window: [0.22, 0.54],
    arc: [0.3, 0.6, 0.6],
  },
  {
    // Puerta con ventanilla y retrovisor; el relleno (oculto en la cabina) es el antebrazo.
    id: "door",
    slot: "primary",
    shapes: [
      box(0.08, 1.3, 1.0),
      box(0.03, 0.46, 0.66, { offset: [0.04, 0.32, 0.06], slot: "glass" }),
      box(0.62, 0.95, 0.9, { offset: [-0.35, -0.1, 0], slot: "secondary" }),
      box(0.24, 0.04, 0.04, { offset: [0.14, 0.4, 0.46], slot: "secondary" }),
      box(0.06, 0.34, 0.16, { offset: [0.26, 0.3, 0.46] }),
    ],
    vehicle: { position: [1.04, 1.95, 2.2] },
    robot: { position: [SHOULDER_X + 0.3, 2.3, 0.02] },
    window: [0.26, 0.6],
    arc: [0.8, 1.0, 0.2],
  },
  {
    id: "step",
    slot: "secondary",
    shapes: [
      box(0.5, 0.5, 0.52),
      box(0.52, 0.06, 0.4, { offset: [0, 0.1, 0.06], slot: "tire" }),
      box(0.52, 0.06, 0.4, { offset: [0, -0.1, 0.06], slot: "tire" }),
    ],
    vehicle: { position: [0.74, 0.62, 1.25] },
    robot: { position: [SHOULDER_X, 1.44, 0.06] },
    window: [0.36, 0.64],
    arc: [0.6, 0.6, 0.3],
  },
  {
    id: "wheelF",
    slot: "tire",
    shapes: frontWheelShapes(),
    vehicle: { position: [FRONT_TRACK_X, WHEEL_RADIUS, FRONT_AXLE_Z] },
    robot: { position: [SHOULDER_X + 0.5, SHOULDER_Y - 0.05, 0], rotation: [-TAU, 0, 0] },
    window: [0.3, 0.62],
    arc: [0.7, 1.0, -0.4],
  },
  {
    id: "wheelR",
    slot: "tire",
    shapes: dualWheelShapes(),
    vehicle: { position: [REAR_TRACK_X, WHEEL_RADIUS, REAR_AXLE_Z] },
    robot: { position: [0.62, 1.0, -0.62], rotation: [-TAU, 0, 0] },
    window: [0.06, 0.4],
    arc: [0.6, 0.6, 0],
  },
  {
    // Depósito de combustible; en el robot, el muslo.
    id: "tank",
    slot: "secondary",
    shapes: [
      cylinder(0.3, 0.95, { rotation: [H, 0, 0] }),
      cylinder(0.31, 0.06, { offset: [0, 0, 0.3], rotation: [H, 0, 0], slot: "accent" }),
      cylinder(0.31, 0.06, { offset: [0, 0, -0.3], rotation: [H, 0, 0], slot: "accent" }),
      cylinder(0.1, 0.06, { offset: [0, 0.31, 0.1], slot: "primary" }),
    ],
    vehicle: { position: [0.78, 0.78, 0.4] },
    robot: { position: [0.56, 2.0, 0.02], rotation: [-H, 0, 0] },
    window: [0.1, 0.46],
    arc: [0.5, 0.9, 0],
  },
  {
    // Parachoques trasero en dos mitades; en el robot, rodilleras.
    id: "rearBumper",
    slot: "secondary",
    shapes: [box(0.9, 0.26, 0.22), box(0.7, 0.05, 0.04, { offset: [0, 0, -0.12], slot: "accent" })],
    vehicle: { position: [0.55, 0.82, BOX_REAR_Z - 0.18] },
    robot: { position: [0.58, 1.58, 0.52], rotation: [0.2, PI, 0] },
    window: [0.16, 0.48],
    arc: [0.4, 1.0, 0.4],
  },
  {
    // Guardabarros trasero; el relleno (oculto en la caja) es la espinilla.
    id: "mudguard",
    slot: "primary",
    shapes: [box(0.9, 0.08, 1.3), box(0.6, 0.78, 1.18, { offset: [-0.08, 0.43, 0], slot: "secondary" })],
    vehicle: { position: [REAR_TRACK_X, 1.06, REAR_AXLE_Z] },
    robot: { position: [0.58, 0.95, 0.42], rotation: [-H, 0, 0] },
    window: [0.08, 0.44],
    arc: [0.5, 0.5, 0.4],
  },
  {
    // Caja de herramientas; en el robot, el pie.
    id: "toolbox",
    slot: "secondary",
    shapes: [
      box(0.78, 0.42, 1.0),
      box(0.8, 0.08, 0.9, { offset: [0, 0.12, 0], slot: "accent" }),
      box(0.7, 0.2, 0.2, { offset: [0, -0.11, 0.56], slot: "tire" }),
    ],
    vehicle: { position: [0.66, 0.56, -0.6] },
    robot: { position: [0.6, 0.215, 0.12] },
    window: [0.04, 0.36],
    arc: [0.4, 0.5, 0.3],
  },
  {
    id: "exhaust",
    slot: "secondary",
    shapes: [
      cylinder(0.11, 1.9),
      cylinder(0.125, 0.08, { offset: [0, 0.55, 0], slot: "accent" }),
      cylinder(0.125, 0.08, { offset: [0, 0.25, 0], slot: "accent" }),
      box(0.2, 0.06, 0.3, { offset: [0, 0.95, -0.08], slot: "tire" }),
    ],
    vehicle: { position: [0.84, 2.3, 1.33] },
    robot: { position: [0.62, 3.82, PACK_Z - 0.1], rotation: [0, 0, -0.1] },
    window: [0.56, 0.86],
    arc: [0.5, 1.2, -0.6],
  },
  {
    // Brazo (oculto en la caja); en el robot, bajo la hombrera.
    id: "upperArm",
    slot: "secondary",
    shapes: [box(0.55, 0.85, 0.6), box(0.58, 0.1, 0.62, { offset: [0, -0.3, 0], slot: "accent" })],
    vehicle: { position: [0.5, 1.6, -1.2], rotation: [H, 0, 0] },
    robot: { position: [SHOULDER_X, 3.05, 0] },
    window: [0.22, 0.52],
    arc: [0.6, 0.9, 0.3],
  },
  {
    // Módulo delantero de la caja; en el robot, hombrera en arco.
    id: "boxF",
    slot: "primary",
    shapes: moduleShapes(true),
    vehicle: { position: [MODULE_W / 2, MODULE_Y, FRONT_MODULE_Z] },
    robot: { position: [SHOULDER_X, SHOULDER_Y, 0], rotation: [0, 0, -0.16], scale: MODULE_ROBOT_SCALE },
    window: [0.34, 0.66],
    arc: [0.9, 1.4, 0.2],
  },
  {
    // Módulo trasero de la caja; en el robot, mitad de la mochila.
    id: "boxR",
    slot: "primary",
    shapes: moduleShapes(false),
    vehicle: { position: [MODULE_W / 2, MODULE_Y, REAR_MODULE_Z] },
    robot: { position: [(MODULE_W / 2) * MODULE_ROBOT_SCALE, SHOULDER_Y, PACK_Z], scale: MODULE_ROBOT_SCALE },
    window: [0.04, 0.44],
    arc: [0.3, 1.8, -0.4],
  },
];

/**
 * Piezas que completan la cabeza en el tramo lento del ritmo épico (de 0,66 a
 * 0,92): la cabeza con los ojos y los escapes, que suben detrás de ella. El
 * resto del cuerpo está montado antes de 0,66.
 */
export const TRUCK_HEAD_PART_IDS = ["head", "exhaustR", "exhaustL"] as const;

/** Pies del robot (para las pruebas de contacto). */
export const TRUCK_FOOT_BASE_ID = "toolbox";

/**
 * Articulaciones de las piernas del robot, de arriba abajo: cadera (pelvis →
 * muslo), rodilla (muslo → espinilla) y tobillo (espinilla → pie), en los dos
 * lados. Las comprueba `truck.test.ts` con las cajas de las piezas.
 */
export const TRUCK_LEG_JOINTS: readonly (readonly [upper: string, lower: string, name: string])[] = (["R", "L"] as const).flatMap(
  (side) =>
    [
      ["pelvis", `tank${side}`, `cadera ${side}`],
      [`tank${side}`, `mudguard${side}`, `rodilla ${side}`],
      [`mudguard${side}`, `${TRUCK_FOOT_BASE_ID}${side}`, `tobillo ${side}`],
    ] as const,
);

export const TRUCK_RIG: Rig = {
  id: "truck",
  parts: [...CENTER_PARTS, ...buildSideParts(SIDE_PARTS)],
  headPartId: "head",
  wheelPartIds: ["wheelFR", "wheelFL", "wheelRR", "wheelRL"],
  handPartIds: ["stepR", "stepL"],
  lockJoints: [
    [SHOULDER_X, 4.2, 0],
    [-SHOULDER_X, 4.2, 0],
    [0.56, 2.45, 0],
    [-0.56, 2.45, 0],
    [0, 4.25, 0],
    [0.58, 1.6, 0.3],
    [-0.58, 1.6, 0.3],
  ],
  cameraScale: 1.1,
};

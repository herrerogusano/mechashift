/**
 * Rig del coche, trasladado de la referencia de diseño
 * (`docs/design/estilos/01-low-poly-plano.html`, núcleo común; el rig es el
 * mismo en los siete estilos).
 *
 * El coche mira hacia +Z con el suelo en y = 0. El robot mide unas 4,3
 * unidades de alto. Las piezas laterales se definen una vez para el lado
 * derecho (+X) y se reflejan para el izquierdo.
 */

import { HALF_PI, TAU, type Vec3 } from "@/lib/math";

import { box, cylinder, mirrorPosition, mirrorRotation, mirrorShape } from "./builders";
import type { ColorSlot, PartPose, PartShape, Rig, RigPart } from "./types";

interface PoseInput {
  readonly position: Vec3;
  readonly rotation?: Vec3;
  readonly scale?: number;
}

function pose(input: PoseInput): PartPose {
  return { position: input.position, rotation: input.rotation ?? [0, 0, 0], scale: input.scale ?? 1 };
}

interface PartInput {
  readonly id: string;
  readonly slot: ColorSlot;
  readonly shapes: readonly PartShape[];
  readonly vehicle: PoseInput;
  readonly robot: PoseInput;
  readonly window: readonly [number, number];
  readonly arc?: Vec3;
}

function centerPart(input: PartInput): RigPart {
  return {
    id: input.id,
    baseId: input.id,
    side: 0,
    slot: input.slot,
    shapes: input.shapes,
    vehicle: pose(input.vehicle),
    robot: pose(input.robot),
    window: input.window,
    ...(input.arc ? { arc: input.arc } : {}),
  };
}

/** Crea las piezas derecha (`R`) e izquierda (`L`) a partir de la definición del lado derecho. */
function sidePair(input: PartInput): RigPart[] {
  return ([1, -1] as const).map((side) => {
    const mirrorPose = (p: PoseInput): PartPose =>
      pose({
        position: mirrorPosition(p.position, side),
        rotation: mirrorRotation(p.rotation ?? [0, 0, 0], side),
        ...(p.scale !== undefined ? { scale: p.scale } : {}),
      });
    return {
      id: `${input.id}${side > 0 ? "R" : "L"}`,
      baseId: input.id,
      side,
      slot: input.slot,
      shapes: input.shapes.map((s) => mirrorShape(s, side)),
      vehicle: mirrorPose(input.vehicle),
      robot: mirrorPose(input.robot),
      window: input.window,
      ...(input.arc ? { arc: mirrorPosition(input.arc, side) } : {}),
    };
  });
}

const H = HALF_PI;

/** Ruedas: separación lateral, radio y anchura. */
const WHEEL_X = 0.86;
const WHEEL_RADIUS = 0.36;
const WHEEL_WIDTH = 0.26;

function wheelShapes(): PartShape[] {
  return [
    cylinder(WHEEL_RADIUS, WHEEL_WIDTH, { rotation: [0, 0, H], slot: "tire" }),
    cylinder(WHEEL_RADIUS * 0.62, WHEEL_WIDTH + 0.02, { rotation: [0, 0, H], slot: "accent" }),
    cylinder(WHEEL_RADIUS * 0.22, WHEEL_WIDTH + 0.06, { rotation: [0, 0, H], slot: "secondary" }),
  ];
}

const CENTER_PARTS: readonly RigPart[] = [
  centerPart({
    id: "grille",
    slot: "secondary",
    shapes: [
      box(1.5, 0.34, 0.22),
      box(1.1, 0.05, 0.05, { offset: [0, 0.06, 0.12], slot: "accent" }),
      box(1.1, 0.05, 0.05, { offset: [0, -0.05, 0.12], slot: "accent" }),
    ],
    vehicle: { position: [0, 0.55, 1.98] },
    robot: { position: [0, 2.36, 0.34] },
    window: [0.2, 0.58],
  }),
  centerPart({
    id: "hood",
    slot: "primary",
    shapes: [box(1.56, 0.12, 1.16), box(0.34, 0.05, 0.98, { offset: [0, 0.075, 0], slot: "accent" })],
    vehicle: { position: [0, 0.86, 1.44], rotation: [0.06, 0, 0] },
    robot: { position: [0, 3.12, 0.37], rotation: [H, 0, 0] },
    window: [0.22, 0.62],
    arc: [0, 0.9, 0.6],
  }),
  centerPart({
    id: "windshield",
    slot: "glass",
    shapes: [box(1.48, 0.06, 0.84)],
    vehicle: { position: [0, 1.18, 0.55], rotation: [0.66, 0, 0] },
    robot: { position: [0, 2.95, -0.53], rotation: [H, 0, 0] },
    window: [0.12, 0.5],
    arc: [0, 1.0, -0.4],
  }),
  centerPart({
    id: "roof",
    slot: "primary",
    shapes: [
      box(1.48, 0.08, 1.0),
      box(1.4, 0.06, 0.66, { offset: [0, -0.185, -0.765], rotation: [-0.61, 0, 0], slot: "glass" }),
    ],
    vehicle: { position: [0, 1.46, -0.27] },
    robot: { position: [0, 2.98, -0.44], rotation: [H, 0, 0] },
    window: [0.1, 0.56],
    arc: [0, 1.3, -0.6],
  }),
  centerPart({
    id: "trunk",
    slot: "primary",
    shapes: [box(1.5, 0.1, 0.75)],
    vehicle: { position: [0, 1.02, -1.65] },
    robot: { position: [0, 2.16, -0.4], rotation: [-H + 0.2, 0, 0] },
    window: [0.08, 0.46],
    arc: [0, 0.8, -0.5],
  }),
  centerPart({
    id: "rearPanel",
    slot: "secondary",
    shapes: [box(1.5, 0.3, 0.1)],
    vehicle: { position: [0, 0.82, -2.03] },
    robot: { position: [0, 3.74, -0.2], rotation: [0.35, 0, 0] },
    window: [0.4, 0.74],
    arc: [0, 1.2, -0.6],
  }),
  centerPart({
    id: "torso",
    slot: "secondary",
    shapes: [box(1.1, 0.8, 0.6), box(0.5, 0.5, 0.1, { offset: [0, 0.05, 0.3], slot: "accent" })],
    vehicle: { position: [0, 0.72, 0.25] },
    robot: { position: [0, 3.02, 0] },
    window: [0.14, 0.55],
    arc: [0, 0.6, 0],
  }),
  centerPart({
    id: "pelvis",
    slot: "secondary",
    shapes: [box(0.95, 0.36, 0.56)],
    vehicle: { position: [0, 0.66, -0.75] },
    robot: { position: [0, 2.32, 0] },
    window: [0.12, 0.5],
    arc: [0, 0.4, 0],
  }),
  centerPart({
    id: "head",
    slot: "primary",
    shapes: [
      box(0.46, 0.44, 0.44),
      box(0.36, 0.1, 0.06, { offset: [0, 0.04, 0.22], slot: "eyes" }),
      box(0.26, 0.14, 0.06, { offset: [0, -0.12, 0.22], slot: "secondary" }),
      box(0.06, 0.2, 0.34, { offset: [0, 0.3, -0.02], slot: "accent" }),
      box(0.05, 0.26, 0.08, { offset: [0.27, 0.12, 0], slot: "accent" }),
      box(0.05, 0.26, 0.08, { offset: [-0.27, 0.12, 0], slot: "accent" }),
    ],
    vehicle: { position: [0, 0.95, -0.25], scale: 0.5 },
    robot: { position: [0, 4.08, 0.02], scale: 1.15 },
    window: [0.66, 0.9],
    arc: [0, 0.5, 0.2],
  }),
];

const SIDE_PARTS: readonly PartInput[] = [
  {
    id: "headlight",
    slot: "glow",
    shapes: [box(0.34, 0.12, 0.06)],
    vehicle: { position: [0.55, 0.72, 2.1] },
    robot: { position: [0.4, 3.42, 0.45], rotation: [0, 0, -0.18] },
    window: [0.34, 0.7],
  },
  {
    id: "taillight",
    slot: "glow",
    shapes: [box(0.3, 0.1, 0.05)],
    vehicle: { position: [0.56, 0.84, -2.09] },
    robot: { position: [0.46, 1.5, 0.24] },
    window: [0.12, 0.5],
  },
  {
    id: "fender",
    slot: "primary",
    shapes: [box(0.2, 0.28, 1.2), box(0.3, 0.24, 1.04, { offset: [-0.22, -0.02, 0], slot: "secondary" })],
    vehicle: { position: [0.84, 0.83, 1.42] },
    robot: { position: [1.1, 2.98, 0], rotation: [H, 0, 0] },
    window: [0.42, 0.8],
  },
  {
    id: "wheelF",
    slot: "tire",
    shapes: wheelShapes(),
    vehicle: { position: [WHEEL_X, WHEEL_RADIUS, 1.3] },
    robot: { position: [1.08, 3.64, -0.04], rotation: [-TAU, 0, 0] },
    window: [0.44, 0.84],
    arc: [0.6, 0.8, 0],
  },
  {
    id: "wheelR",
    slot: "tire",
    shapes: wheelShapes(),
    vehicle: { position: [WHEEL_X, WHEEL_RADIUS, -1.3] },
    robot: { position: [0.86, 0.82, -0.16], rotation: [-TAU, 0, 0] },
    window: [0.08, 0.5],
    arc: [0.5, 0.4, 0],
  },
  {
    id: "door",
    slot: "primary",
    shapes: [
      box(0.09, 0.42, 1.38),
      box(0.06, 0.34, 1.16, { offset: [-0.02, 0.39, -0.04], rotation: [0, 0, 0.2], slot: "glass" }),
    ],
    vehicle: { position: [0.87, 0.86, -0.1] },
    robot: { position: [0.86, 3.42, -0.62], rotation: [-H, 0.6, H] },
    window: [0.04, 0.58],
    arc: [1.0, 1.4, -0.4],
  },
  {
    id: "sillF",
    slot: "primary",
    shapes: [box(0.2, 0.3, 0.92), box(0.3, 0.26, 0.84, { offset: [-0.2, 0, 0], slot: "secondary" })],
    vehicle: { position: [0.84, 0.5, 0.47] },
    robot: { position: [1.14, 1.95, 0.04], rotation: [H, 0, 0] },
    window: [0.46, 0.82],
  },
  {
    id: "sillR",
    slot: "primary",
    shapes: [box(0.2, 0.3, 0.92), box(0.3, 0.28, 0.86, { offset: [-0.19, 0, 0], slot: "secondary" })],
    vehicle: { position: [0.84, 0.5, -0.47] },
    robot: { position: [0.52, 1.95, 0], rotation: [H, 0, 0] },
    window: [0.1, 0.46],
  },
  {
    id: "quarter",
    slot: "primary",
    shapes: [box(0.2, 0.32, 1.2), box(0.34, 0.28, 1.08, { offset: [-0.22, -0.02, 0], slot: "secondary" })],
    vehicle: { position: [0.84, 0.84, -1.42] },
    robot: { position: [0.62, 0.92, 0], rotation: [H, 0, 0] },
    window: [0.08, 0.46],
  },
  {
    id: "bumper",
    slot: "secondary",
    shapes: [box(0.76, 0.3, 0.24), box(0.5, 0.06, 0.05, { offset: [0, 0.06, -0.12], slot: "accent" })],
    vehicle: { position: [0.4, 0.55, -1.98] },
    robot: { position: [0.5, 0.15, 0.14], rotation: [0, H, 0] },
    window: [0.06, 0.42],
  },
  {
    id: "hand",
    slot: "secondary",
    shapes: [box(0.28, 0.3, 0.32), box(0.08, 0.16, 0.24, { offset: [-0.12, -0.04, 0], slot: "accent" })],
    vehicle: { position: [0.42, 0.6, 1.0] },
    robot: { position: [1.12, 1.32, 0.06] },
    window: [0.56, 0.86],
    arc: [0.6, 0.2, 0.4],
  },
];

/**
 * Orden de las piezas laterales igual que en la referencia: primero todas las
 * del lado derecho y después todas las del izquierdo.
 */
function buildSideParts(): RigPart[] {
  const pairs = SIDE_PARTS.map(sidePair);
  return [...pairs.map((pair) => pair[0]), ...pairs.map((pair) => pair[1])].filter(
    (part): part is RigPart => part !== undefined,
  );
}

export const CAR_RIG: Rig = {
  id: "car",
  parts: [...CENTER_PARTS, ...buildSideParts()],
  headPartId: "head",
  lockJoints: [
    [1.08, 3.55, 0],
    [-1.08, 3.55, 0],
    [0.5, 2.3, 0],
    [-0.5, 2.3, 0],
    [0, 3.8, 0],
    [0.55, 1.45, 0.1],
    [-0.55, 1.45, 0.1],
  ],
};

/**
 * Rig del caza a reacción: caza genérico de ala en delta con canards, dos
 * derivas inclinadas y dos toberas, que se convierte en el robot más esbelto y
 * anguloso de los cuatro.
 *
 * Mismo modelo de datos y mismas convenciones que el coche, la moto y el
 * camión: el caza mira hacia +Z apoyado en su tren de aterrizaje (y = 0 es el
 * suelo), las piezas laterales se definen para el lado derecho (+X) y se
 * reflejan, y cada pieza tiene pose de vehículo, pose de robot y ventana
 * temporal.
 *
 * Qué pieza va a dónde (vehículo → robot), en el orden en que se mueven:
 * - Piernas, primero: toberas → pies (botas de empuje); aletas ventrales →
 *   punteras; tren principal → talones; mitades del fuselaje trasero →
 *   espinillas; tomas de aire → muslos; canards → rodilleras.
 * - Tronco: panza → pelvis; tren delantero → se recoge en la pelvis; fuselaje
 *   central → mochila; cabina → pecho, cabeceando 90° hacia delante, con la
 *   cúpula como quilla del pecho.
 * - Brazos: brazos y manos (ocultos en el fuselaje); derivas → antebrazos con
 *   la hoja hacia fuera; extensiones del borde de ataque → hombreras en punta;
 *   alas → a la espalda, abiertas en V, lo último del cuerpo en encajar.
 * - En el tramo lento: el morro se levanta detrás de la mochila, el lomo sube
 *   como gorguera y la cabeza sale del lomo y enciende los ojos.
 *
 * El robot mide unas 4,6 unidades hasta la cresta, como el del coche; con las
 * alas en V detrás de los hombros, `cameraScale` aleja un 4 % la cámara épica
 * para que el plano final tenga el mismo aire por arriba.
 */

import { HALF_PI, type Vec3 } from "@/lib/math";

import { box, buildSideParts, centerPart, cone, cylinder, prism3, type PartInput } from "./builders";
import { rotateXYZ } from "./contact";
import type { Rig, RigPart } from "./types";

const H = HALF_PI;
const PI = Math.PI;

/** Altura del eje del fuselaje sobre el suelo (apoyado en el tren). */
const AXIS_Y = 1.12;

/** Tramos del fuselaje a lo largo de Z: morro, cabina, central y trasero (las toberas detrás). */
const NOSE_LEN = 1.3;
const COCKPIT_LEN = 1.3;
const MID_LEN = 1.6;
const REAR_LEN = 1.4;
const COCKPIT_Z = 1.55;
const NOSE_Z = COCKPIT_Z + COCKPIT_LEN / 2 + NOSE_LEN / 2;
const MID_Z = COCKPIT_Z - COCKPIT_LEN / 2 - MID_LEN / 2;
const REAR_Z = MID_Z - MID_LEN / 2 - REAR_LEN / 2;
const NOZZLE_Z = REAR_Z - REAR_LEN / 2 - 0.22;

/**
 * Ala en delta: prisma triangular (radio 1) aplastado, estirado con
 * `WING_SCALE` y girado `WING_TURN` sobre el eje vertical para que la punta
 * quede hacia fuera y hacia atrás y el borde de salida casi recto.
 */
const WING_SCALE: Vec3 = [1.7, 1, 1.4];
const WING_TURN = H + 0.2;
const WING_THICKNESS = 0.08;
const WING_VEHICLE_X = 0.78;

/** Vértice de un prisma triangular de radio 1 (los de `CylinderGeometry` con 3 lados). */
function prismVertex(index: 0 | 1 | 2, scale: Vec3, rotation: Vec3): Vec3 {
  const theta = (index * 2 * PI) / 3;
  return rotateXYZ([Math.sin(theta) * scale[0], 0, Math.cos(theta) * scale[2]], rotation);
}

/** Punta del ala en coordenadas de la pieza (donde va la luz de navegación). */
const WING_TIP = prismVertex(0, WING_SCALE, [0, WING_TURN, 0]);

const CENTER_PARTS: readonly RigPart[] = [
  centerPart({
    id: "nose",
    slot: "primary",
    shapes: [
      cone(0.02, 0.38, NOSE_LEN),
      cylinder(0.385, 0.06, { offset: [0, -NOSE_LEN / 2 + 0.12, 0], slot: "accent" }),
      cone(0.02, 0.1, 0.3, { offset: [0, NOSE_LEN / 2 - 0.05, 0], slot: "secondary" }),
    ],
    vehicle: { position: [0, AXIS_Y, NOSE_Z], rotation: [H, 0, 0] },
    robot: { position: [0, 3.95, -0.86], rotation: [-0.28, 0, 0] },
    window: [0.32, 0.84],
    arc: [0, 1.4, 0.2],
  }),
  centerPart({
    // Cabina: en el robot cabecea 90° hacia delante; la cúpula es la quilla del pecho.
    id: "cockpit",
    slot: "primary",
    shapes: [
      box(0.86, 0.62, COCKPIT_LEN),
      prism3(0.27, 0.95, { offset: [0, 0.34, 0.1], rotation: [-H, 0, 0], scale: [0.8, 1, 1], slot: "glass" }),
      box(0.5, 0.08, 0.1, { offset: [0, 0.5, -0.45], slot: "secondary" }),
      box(0.04, 0.08, COCKPIT_LEN - 0.2, { offset: [0.44, 0.05, 0], slot: "accent" }),
      box(0.04, 0.08, COCKPIT_LEN - 0.2, { offset: [-0.44, 0.05, 0], slot: "accent" }),
    ],
    vehicle: { position: [0, AXIS_Y, COCKPIT_Z] },
    robot: { position: [0, 3.42, 0.14], rotation: [H, 0, 0] },
    window: [0.2, 0.58],
    arc: [0, 1.1, 0.6],
  }),
  centerPart({
    // Lomo detrás de la cúpula; en el robot, gorguera alta detrás de la cabeza.
    id: "spine",
    slot: "primary",
    shapes: [
      box(0.44, 0.2, 1.2),
      prism3(0.16, 1.1, { offset: [0, 0.12, 0], rotation: [-H, 0, 0], slot: "secondary" }),
    ],
    vehicle: { position: [0, AXIS_Y + 0.38, MID_Z + 0.2] },
    robot: { position: [0, 4.28, -0.2], rotation: [-H + 0.35, 0, 0], scale: 0.62 },
    window: [0.6, 0.88],
    arc: [0, 1.2, 0],
  }),
  centerPart({
    // Fuselaje central; en el robot, la mochila donde se anclan las alas.
    id: "midBody",
    slot: "primary",
    shapes: [
      box(1.0, 0.6, MID_LEN),
      box(1.02, 0.08, 0.12, { offset: [0, 0.1, MID_LEN / 2 - 0.2], slot: "accent" }),
      box(0.6, 0.06, MID_LEN - 0.3, { offset: [0, -0.32, 0], slot: "secondary" }),
    ],
    vehicle: { position: [0, AXIS_Y, MID_Z] },
    robot: { position: [0, 3.5, -0.46], rotation: [-H, 0, 0] },
    window: [0.16, 0.5],
    arc: [0, 1.4, -0.2],
  }),
  centerPart({
    id: "belly",
    slot: "secondary",
    shapes: [box(0.8, 0.3, 1.1), box(0.5, 0.06, 0.9, { offset: [0, -0.17, 0], slot: "accent" })],
    vehicle: { position: [0, AXIS_Y - 0.4, MID_Z] },
    robot: { position: [0, 2.72, 0.04], rotation: [0, H, 0] },
    window: [0.08, 0.38],
    arc: [0, 0.6, 0.3],
  }),
  centerPart({
    id: "noseGear",
    slot: "secondary",
    shapes: [
      cylinder(0.15, 0.12, { rotation: [0, 0, H], slot: "tire" }),
      box(0.08, 0.72, 0.08, { offset: [0, 0.36, 0] }),
      box(0.16, 0.06, 0.2, { offset: [0, 0.12, 0], slot: "accent" }),
      // Faro de rodaje en la pata del tren delantero.
      box(0.16, 0.1, 0.06, { offset: [0, 0.34, 0.07], slot: "glow" }),
    ],
    vehicle: { position: [0, 0.15, COCKPIT_Z + 0.2] },
    robot: { position: [0, 2.62, -0.12], rotation: [H, 0, 0] },
    window: [0.02, 0.3],
    arc: [0, 0.8, 0.4],
  }),
  centerPart({
    id: "head",
    slot: "primary",
    shapes: [
      box(0.4, 0.36, 0.42),
      // Visera en V: dos ojos rasgados que bajan hacia el centro.
      box(0.16, 0.05, 0.04, { offset: [0.09, 0.04, 0.215], rotation: [0, 0, 0.32], slot: "eyes" }),
      box(0.16, 0.05, 0.04, { offset: [-0.09, 0.04, 0.215], rotation: [0, 0, -0.32], slot: "eyes" }),
      prism3(0.16, 0.12, { offset: [0, -0.14, 0.2], rotation: [-H, 0, 0], scale: [1.2, 1, 0.8], slot: "secondary" }),
      // Cresta en punta hacia atrás.
      prism3(0.26, 0.05, { offset: [0, 0.18, -0.06], rotation: [0, 0, H], scale: [1, 1, 1.2], slot: "accent" }),
      box(0.05, 0.2, 0.3, { offset: [0.22, -0.02, -0.02], slot: "secondary" }),
      box(0.05, 0.2, 0.3, { offset: [-0.22, -0.02, -0.02], slot: "secondary" }),
    ],
    vehicle: { position: [0, AXIS_Y, MID_Z + 0.3], scale: 0.5 },
    robot: { position: [0, 4.29, 0.12], scale: 1.12 },
    window: [0.66, 0.9],
    arc: [0, 1.1, 0.3],
  }),
];

const SIDE_PARTS: readonly PartInput[] = [
  {
    id: "wing",
    slot: "primary",
    shapes: [
      prism3(1, WING_THICKNESS, { rotation: [0, WING_TURN, 0], scale: WING_SCALE }),
      box(0.9, 0.02, 0.08, { offset: [WING_TIP[0] * 0.55, 0.04, WING_TIP[2] * 0.55 + 0.12], rotation: [0, -0.5, 0], slot: "accent" }),
      // Luz de navegación en la punta.
      box(0.2, 0.1, 0.24, { offset: [WING_TIP[0] - 0.12, 0.02, WING_TIP[2] + 0.06], slot: "glow" }),
    ],
    vehicle: { position: [WING_VEHICLE_X, AXIS_Y - 0.08, MID_Z - 0.2] },
    robot: { position: [0.58, 3.66, -0.72], rotation: [H + 0.3, 0.8, -0.35], scale: 0.64 },
    window: [0.3, 0.66],
    arc: [1.0, 1.5, -0.4],
  },
  {
    // Deriva inclinada con su carenado; en el robot, antebrazo con la hoja hacia fuera.
    id: "fin",
    slot: "primary",
    shapes: [
      box(0.22, 0.2, 1.1, { slot: "secondary" }),
      prism3(0.56, 0.05, { offset: [0, 0.38, -0.12], rotation: [-2.3, 0, H], scale: [1, 1, 1.15] }),
      box(0.07, 0.16, 0.14, { offset: [0, 0.72, -0.46], slot: "glow" }),
      box(0.235, 0.06, 0.9, { offset: [0, 0.04, 0], slot: "accent" }),
    ],
    vehicle: { position: [0.42, AXIS_Y + 0.38, REAR_Z], rotation: [0, 0, -0.32] },
    robot: { position: [0.78, 2.6, 0.04], rotation: [-H, 0, -0.45] },
    window: [0.26, 0.58],
    arc: [0.7, 1.2, 0.4],
  },
  {
    id: "canard",
    slot: "primary",
    shapes: [prism3(0.42, 0.04, { rotation: [0, H + 0.5, 0], scale: [1, 1, 1.1] }), box(0.12, 0.08, 0.12, { slot: "secondary" })],
    vehicle: { position: [0.72, AXIS_Y + 0.12, COCKPIT_Z - 0.1] },
    robot: { position: [0.4, 1.82, 0.34], rotation: [-H + 0.25, 0, 0.25] },
    window: [0.2, 0.5],
    arc: [0.5, 0.8, 0.4],
  },
  {
    // Extensión del borde de ataque; en el robot, hombrera en punta.
    id: "lerx",
    slot: "primary",
    shapes: [
      prism3(0.5, 0.05, { rotation: [0, 0, 0], scale: [0.6, 1, 2.0] }),
      box(0.05, 0.04, 0.7, { offset: [0.12, 0.03, 0], slot: "accent" }),
    ],
    vehicle: { position: [0.5, AXIS_Y - 0.02, MID_Z + MID_LEN / 2 + 0.1] },
    robot: { position: [0.72, 3.92, 0.04], rotation: [-H + 0.35, 0, -0.3], scale: 0.55 },
    window: [0.4, 0.64],
    arc: [0.6, 1.0, 0.2],
  },
  {
    // Toma de aire con su boca oscura y las luces de formación; en el robot, el muslo.
    id: "intake",
    slot: "primary",
    shapes: [
      box(0.42, 0.56, 1.2),
      box(0.36, 0.46, 0.04, { offset: [0, 0, 0.6], slot: "tire" }),
      box(0.03, 0.1, 0.72, { offset: [0.22, 0.12, -0.05], slot: "glow" }),
      box(0.43, 0.05, 1.0, { offset: [0, -0.2, -0.05], slot: "secondary" }),
    ],
    vehicle: { position: [0.66, AXIS_Y - 0.06, COCKPIT_Z - COCKPIT_LEN / 2] },
    robot: { position: [0.4, 2.15, 0.02], rotation: [-H, 0, 0] },
    window: [0.1, 0.44],
    arc: [0.6, 0.8, 0.2],
  },
  {
    // Mitad del fuselaje trasero (motor); en el robot, la espinilla.
    id: "nacelle",
    slot: "primary",
    shapes: [
      box(0.48, 0.58, REAR_LEN),
      box(0.08, 0.04, REAR_LEN - 0.3, { offset: [0.1, -0.31, 0], slot: "accent" }),
      box(0.49, 0.1, 0.12, { offset: [0, 0, -REAR_LEN / 2 + 0.12], slot: "secondary" }),
      // Quilla bajo el motor; en el robot, la arista de la espinilla.
      prism3(0.16, 0.05, { offset: [0.04, -0.34, 0.05], rotation: [0, 0, H], scale: [1, 1, 3.6] }),
    ],
    vehicle: { position: [0.25, AXIS_Y, REAR_Z] },
    robot: { position: [0.4, 0.95, 0.02], rotation: [-H, 0, 0] },
    window: [0.06, 0.4],
    arc: [0.5, 0.9, 0.2],
  },
  {
    // Tobera; en el robot, el pie (bota de empuje), con la boca hacia el suelo.
    id: "nozzle",
    slot: "secondary",
    shapes: [
      cone(0.3, 0.25, 0.46),
      cylinder(0.21, 0.47, { slot: "tire" }),
      cylinder(0.31, 0.05, { offset: [0, 0.2, 0], slot: "accent" }),
    ],
    vehicle: { position: [0.25, AXIS_Y, NOZZLE_Z], rotation: [-H, 0, 0] },
    robot: { position: [0.4, 0.24, 0.0], rotation: [-PI, 0, 0] },
    window: [0.04, 0.36],
    arc: [0.5, 0.6, -0.2],
  },
  {
    id: "ventralFin",
    slot: "secondary",
    shapes: [prism3(0.4, 0.04, { scale: [0.8, 1, 1.2] })],
    vehicle: { position: [0.36, AXIS_Y - 0.42, REAR_Z - 0.1], rotation: [0, 0, H + 0.45] },
    robot: { position: [0.4, 0.04, 0.42] },
    window: [0.12, 0.42],
    arc: [0.4, 0.5, 0.3],
  },
  {
    id: "mainGear",
    slot: "secondary",
    shapes: [
      cylinder(0.17, 0.14, { rotation: [0, 0, H], slot: "tire" }),
      box(0.08, 0.85, 0.08, { offset: [0, 0.425, 0] }),
      box(0.18, 0.06, 0.22, { offset: [0, 0.14, 0], slot: "accent" }),
    ],
    vehicle: { position: [0.78, 0.17, MID_Z + 0.1] },
    // Talón: la rueda queda un poco en el aire para que la del juguete, más gorda, tampoco pase del suelo.
    robot: { position: [0.4, 0.22, -0.42] },
    window: [0.02, 0.32],
    arc: [0.4, 0.4, 0],
  },
  {
    // Brazo (oculto en el fuselaje central).
    id: "upperArm",
    slot: "secondary",
    shapes: [box(0.32, 0.85, 0.34), box(0.34, 0.08, 0.36, { offset: [0, -0.3, 0], slot: "accent" })],
    vehicle: { position: [0.22, AXIS_Y, MID_Z - 0.2], rotation: [H, 0, 0] },
    robot: { position: [0.7, 3.55, 0.02] },
    window: [0.24, 0.5],
    arc: [0.6, 1.0, 0.2],
  },
  {
    // Mano (oculta en el fuselaje central).
    id: "hand",
    slot: "secondary",
    shapes: [box(0.24, 0.3, 0.28), box(0.06, 0.18, 0.22, { offset: [-0.11, -0.04, 0.02], slot: "accent" })],
    vehicle: { position: [0.24, AXIS_Y, MID_Z + 0.5] },
    robot: { position: [0.78, 1.9, 0.06] },
    window: [0.36, 0.62],
    arc: [0.6, 0.4, 0.4],
  },
];

/**
 * Piezas que completan la cabeza en el tramo lento del ritmo épico (de 0,66 a
 * 0,92): la cabeza con los ojos, el lomo (gorguera) y el morro, que se levanta
 * detrás de la mochila. El resto del cuerpo está montado antes de 0,66.
 */
export const JET_HEAD_PART_IDS = ["head", "spine", "nose"] as const;

/** Pies del robot (para las pruebas de contacto). */
export const JET_FOOT_BASE_ID = "nozzle";

/**
 * Articulaciones de las piernas del robot, de arriba abajo: cadera (pelvis →
 * muslo), rodilla (muslo → espinilla) y tobillo (espinilla → pie), en los dos
 * lados. Las comprueba `jet.test.ts` con las cajas de las piezas.
 */
export const JET_LEG_JOINTS: readonly (readonly [upper: string, lower: string, name: string])[] = (["R", "L"] as const).flatMap(
  (side) =>
    [
      ["belly", `intake${side}`, `cadera ${side}`],
      [`intake${side}`, `nacelle${side}`, `rodilla ${side}`],
      [`nacelle${side}`, `${JET_FOOT_BASE_ID}${side}`, `tobillo ${side}`],
    ] as const,
);

/**
 * Las poses de robot del tronco, los brazos, las alas y la cabeza están
 * escritas con el tronco alto; todas bajan esta altura (las piernas no). Así
 * la pelvis entra en los muslos y el robot, con su cresta, cabe en el mismo
 * encuadre que el coche.
 */
export const JET_TORSO_DROP = 0.18;
const LEG_BASE_IDS: ReadonlySet<string> = new Set(["intake", "nacelle", JET_FOOT_BASE_ID, "ventralFin", "mainGear", "canard"]);

function dropTorso(part: RigPart): RigPart {
  if (LEG_BASE_IDS.has(part.baseId)) return part;
  const [x, y, z] = part.robot.position;
  return { ...part, robot: { ...part.robot, position: [x, y - JET_TORSO_DROP, z] } };
}

export const JET_RIG: Rig = {
  id: "jet",
  parts: [...CENTER_PARTS, ...buildSideParts(SIDE_PARTS)].map(dropTorso),
  headPartId: "head",
  // El fuego del infernal sale de las toberas (en el robot, los pies) y de las manos.
  wheelPartIds: ["nozzleR", "nozzleL"],
  handPartIds: ["handR", "handL"],
  lockJoints: [
    [0.7, 4.0 - JET_TORSO_DROP, 0],
    [-0.7, 4.0 - JET_TORSO_DROP, 0],
    [0.4, 2.45, 0],
    [-0.4, 2.45, 0],
    [0, 4.1 - JET_TORSO_DROP, 0],
    [0.4, 1.6, 0.2],
    [-0.4, 1.6, 0.2],
  ],
  // Las alas en V y la cresta asoman por arriba en el plano final: un poco más de aire que el coche.
  cameraScale: 1.04,
};

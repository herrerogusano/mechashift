/**
 * Modelo de datos de los rigs de MechaShift.
 *
 * Un rig es una lista de piezas. Cada pieza se dibuja con primitivas, toma su
 * color de una ranura y tiene dos poses (vehículo y robot) y una ventana
 * temporal dentro de la transformación. Las poses intermedias las calcula
 * `poseAt` (ver `pose.ts`), sin estado ni aleatoriedad.
 */

import type { Vec3 } from "@/lib/math";

export type RigId = "car" | "bike" | "truck" | "jet";

/** Ranuras de color. Cada acabado define un material para cada una. */
export const COLOR_SLOTS = [
  "primary",
  "secondary",
  "accent",
  "glow",
  "eyes",
  "tire",
  "glass",
] as const;

export type ColorSlot = (typeof COLOR_SLOTS)[number];

/**
 * Primitivas geométricas. Las medidas siguen la referencia de diseño:
 * - `box`: caja de `width × height × depth` (el acabado decide el biselado).
 * - `cylinder`: cilindro de radio `radius` y altura `height` (el acabado decide los segmentos).
 * - `pyramid`: pirámide de base cuadrada (cilindro de 4 lados con radio superior 0).
 * - `prism3`: prisma triangular (cilindro de 3 lados).
 * - `cone`: tronco de cono con radios superior e inferior.
 */
export type Primitive =
  | { readonly kind: "box"; readonly width: number; readonly height: number; readonly depth: number }
  | { readonly kind: "cylinder"; readonly radius: number; readonly height: number }
  | { readonly kind: "pyramid"; readonly radius: number; readonly height: number }
  | { readonly kind: "prism3"; readonly radius: number; readonly height: number }
  | {
      readonly kind: "cone";
      readonly radiusTop: number;
      readonly radiusBottom: number;
      readonly height: number;
    };

/** Una malla dentro de una pieza, en coordenadas locales de la pieza. */
export interface PartShape {
  readonly primitive: Primitive;
  /** Desplazamiento respecto al origen de la pieza. */
  readonly offset?: Vec3;
  /** Rotación de Euler (orden XYZ), en radianes. */
  readonly rotation?: Vec3;
  /** Escala por eje. */
  readonly scale?: Vec3;
  /** Ranura de color; si falta, se usa la de la pieza. */
  readonly slot?: ColorSlot;
}

/** Pose de una pieza: posición, rotación de Euler (XYZ) y escala uniforme. */
export interface PartPose {
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: number;
}

/** Lado de una pieza simétrica: 1 derecha (+X), -1 izquierda, 0 central. */
export type PartSide = 1 | -1 | 0;

export interface RigPart {
  /** Identificador único dentro del rig (las piezas laterales llevan sufijo `R` o `L`). */
  readonly id: string;
  /** Identificador sin el sufijo de lado; los kits de los acabados lo usan para encontrar la pieza. */
  readonly baseId: string;
  readonly side: PartSide;
  /** Ranura de color por defecto de las mallas de la pieza. */
  readonly slot: ColorSlot;
  readonly shapes: readonly PartShape[];
  readonly vehicle: PartPose;
  readonly robot: PartPose;
  /** Ventana `[t0, t1]` dentro de `[0, 1]` en la que la pieza se mueve. */
  readonly window: readonly [number, number];
  /**
   * Desplazamiento del punto de control de la trayectoria respecto al punto
   * medio entre poses. Si falta, la pieza sale hacia fuera y hacia arriba.
   */
  readonly arc?: Vec3;
}

export interface Rig {
  readonly id: RigId;
  readonly parts: readonly RigPart[];
  /** Pieza que lleva los ojos; la luz de los ojos la sigue. */
  readonly headPartId: string;
  /**
   * Ruedas y manos del rig, para los efectos que salen de ellas estén donde
   * estén (por ejemplo, el fuego del acabado infernal).
   */
  readonly wheelPartIds: readonly string[];
  readonly handPartIds: readonly string[];
  /** Articulaciones del robot donde saltan chispas al encajar. */
  readonly lockJoints: readonly Vec3[];
  /**
   * Escala del encuadre final de la cámara épica (distancia y altura del punto
   * de mira) respecto a la del coche, para robots más altos. Obligatoria: cada
   * rig declara la suya (1 es el encuadre del coche), para que la cámara épica
   * no use en silencio la de otro vehículo.
   */
  readonly cameraScale: number;
}

/**
 * Modelo de datos de los acabados.
 *
 * Un acabado define todo lo visual que no es la forma ni el movimiento de las
 * piezas: materiales por ranura de color, iluminación, entorno, efectos, kit
 * de piezas decorativas y curva de frenado. Los rigs no conocen los acabados;
 * un acabado nuevo no requiere cambios en ningún rig.
 */

import type {
  Camera,
  Color,
  Fog,
  FogExp2,
  Material,
  Object3D,
  Scene,
  ToneMapping,
  WebGLRenderer,
} from "three";

import type { EasingFn } from "@/lib/easing";
import type { Vec3 } from "@/lib/math";
import type { KitAddition } from "@/lib/rigs/kit";
import type { ColorSlot, RigId } from "@/lib/rigs/types";
import type { QualityLevel } from "@/lib/scene/quality";
import type { TransformState } from "@/lib/transform/state";

/** Identificadores de los acabados, en el orden en que se recorren con la tecla A. */
export const FINISH_IDS = [
  "low-poly-plano",
  "metalico-pulido",
  "comic",
  "neon",
  "juguete",
  "industrial",
  "infernal",
] as const;

export type FinishId = (typeof FINISH_IDS)[number];

/** Zonas de color que elige el usuario (hexadecimal `#RRGGBB`). */
export interface ZoneColors {
  /** Carrocería. */
  readonly body: string;
  /** Detalles. */
  readonly details: string;
  /** Acento. */
  readonly accent: string;
  /** Luces u ojos. */
  readonly lights: string;
}

export type ColorZone = keyof ZoneColors;

/** Ranuras del rig cuyo color sale de una zona del usuario. */
export type ZoneSlot = Exclude<ColorSlot, "tire" | "glass">;

/** Ranuras con color fijo del acabado (no dependen de las zonas). */
export type FixedSlot = Extract<ColorSlot, "tire" | "glass">;

/** Color de cada ranura del rig, ya resuelto. */
export type SlotColors = Readonly<Record<ColorSlot, string>>;

/** Materiales de las siete ranuras y los recursos que comparten (texturas). */
export interface MaterialSet {
  readonly materials: Readonly<Record<ColorSlot, Material>>;
  /**
   * Cambia el color de los materiales existentes (sin crear ni liberar
   * ninguno), respetando cómo usa cada ranura su color en el acabado.
   */
  setColors(colors: SlotColors): void;
  /** Libera materiales y texturas. */
  dispose(): void;
}

/** Sombra de una luz. Sin `camera`, se usa la cámara de sombra por defecto de three.js. */
export interface ShadowSpec {
  readonly mapSize: number;
  readonly camera?: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    readonly near?: number;
    readonly far?: number;
  };
  readonly bias: number;
  readonly normalBias?: number;
  readonly radius?: number;
}

export type LightSpec =
  | {
      readonly kind: "ambient";
      readonly color: string;
      readonly intensity: number;
    }
  | {
      readonly kind: "hemisphere";
      readonly skyColor: string;
      readonly groundColor: string;
      readonly intensity: number;
    }
  | {
      readonly kind: "directional";
      readonly color: string;
      readonly intensity: number;
      readonly position: Vec3;
      readonly shadow?: ShadowSpec;
    }
  | {
      /** Foco que apunta al origen. */
      readonly kind: "spot";
      readonly color: string;
      readonly intensity: number;
      readonly distance: number;
      readonly angle: number;
      readonly penumbra: number;
      readonly decay: number;
      readonly position: Vec3;
      readonly shadow?: ShadowSpec;
    }
  | {
      readonly kind: "point";
      readonly color: string;
      readonly intensity: number;
      readonly distance: number;
      readonly decay: number;
      readonly position: Vec3;
    };

/** Contexto con el que un acabado construye su entorno. */
export interface EnvironmentContext {
  readonly quality: QualityLevel;
}

/** Contexto con el que un acabado construye su postproceso. */
export interface FinishRenderContext {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera;
  readonly quality: QualityLevel;
}

/** Ids de las piezas de un rig de las que salen efectos. */
export interface EffectAnchors {
  readonly wheels: readonly string[];
  readonly hands: readonly string[];
  readonly head: string;
}

export interface EnvironmentFrame {
  readonly dt: number;
  readonly elapsed: number;
  readonly progress: number;
  readonly state: TransformState;
  /** `prefers-reduced-motion`: el entorno no parpadea ni se desplaza. */
  readonly reducedMotion: boolean;
  /** Grupo de una pieza del rig (para emitir partículas desde ella). */
  part(id: string): Object3D | undefined;
  /** Identificadores de todas las piezas del rig. */
  readonly partIds: readonly string[];
  /**
   * Piezas del rig activo de las que salen efectos (ruedas, manos y cabeza),
   * para que el entorno no dependa de los ids de un vehículo concreto.
   */
  readonly anchors: EffectAnchors;
  /** Materiales de las ranuras (para animar su brillo). */
  readonly materials: Readonly<Record<ColorSlot, Material>>;
}

/**
 * Mapa de entorno (reflejos) de la escena: la sala de estudio `RoomEnvironment`
 * de three.js prefiltrada con `PMREMGenerator.fromScene(room, blur)`.
 */
export interface EnvironmentMapSpec {
  readonly preset: "room";
  readonly blur: number;
  readonly intensity: number;
}

/** Entorno de un acabado: objetos de la escena y, si se anima, su actualización por fotograma. */
export interface FinishEnvironment {
  readonly object: Object3D;
  readonly fog: Fog | FogExp2 | null;
  /** Fondo opaco de la escena; `null` para un lienzo transparente sobre el fondo CSS. */
  readonly background: Color | null;
  update?(frame: EnvironmentFrame): void;
  /** Las piezas encajan como robot. */
  onLock?(): void;
  /** Tamaño del lienzo en píxeles CSS y densidad de píxeles del render. */
  setSize?(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

export interface PipelineFrame {
  readonly state: TransformState;
  /** `prefers-reduced-motion`: sin estelas ni efectos que dependan del movimiento. */
  readonly reducedMotion: boolean;
}

/** Postproceso: sustituye a `renderer.render(scene, camera)`. */
export interface RenderPipeline {
  render(frame: PipelineFrame): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export interface SparkStyle {
  readonly color: string;
  readonly size: number;
  readonly speed: number;
  readonly blending: "normal" | "additive";
}

/** Aristas de luz dibujadas sobre cada malla (neón). */
export interface EdgeLinesSpec {
  /** Ángulo mínimo entre caras (grados) para dibujar la arista. */
  readonly thresholdAngle: number;
  readonly opacity: number;
  /** Color de las aristas por ranura (las ranuras que faltan no llevan aristas). */
  readonly colors: Readonly<Partial<Record<ColorSlot, EdgeLineColor>>>;
}

/**
 * Color de las aristas de una ranura: el de una zona del usuario (`zone`) o,
 * si no la tiene, el color fijo `color`; multiplicado por `boost` para que
 * brille con el resplandor.
 */
export interface EdgeLineColor {
  readonly color: string;
  readonly boost: number;
  readonly zone?: ColorZone;
}

/** Destello de pantalla completa al encajar. */
export interface FlashSpec {
  readonly peakOpacity: number;
  readonly background: string;
}

export interface FinishEffects {
  /** Multiplicador de la sacudida de cámara al encajar. */
  readonly shakeMultiplier: number;
  readonly sparks: SparkStyle;
  /** Intensidad máxima de la luz puntual de los ojos. */
  readonly eyeLight: number;
  readonly edgeLines?: EdgeLinesSpec;
  /**
   * Destello al encajar propio del acabado (opacidad máxima y fondo CSS). Sin
   * él, el del ritmo épico (`EPIC_RHYTHM.flash`).
   */
  readonly flash?: FlashSpec;
  /**
   * Postproceso opcional. Si se usa un efecto que no borra el lienzo por sí
   * mismo (por ejemplo `OutlineEffect`), el pipeline debe fijar
   * `autoClear = true` en el efecto.
   */
  readonly createPipeline?: (context: FinishRenderContext) => RenderPipeline;
}

/** Capas HTML del acabado alrededor del lienzo. */
export interface FinishOverlays {
  /**
   * Fondo CSS de una capa detrás del lienzo que gira y solo se ve mientras las
   * piezas se mueven (líneas de velocidad).
   */
  readonly speedLines?: string;
  /** Capa fija delante del lienzo (líneas de barrido, resplandor). */
  readonly front?: { readonly background: string; readonly blendMode: "normal" | "screen" };
  /** Rótulo que salta al encajar como robot y al volver a vehículo. */
  readonly burst?: {
    readonly lock: string;
    readonly land: string;
    readonly color: string;
    readonly outline: string;
  };
}

/** Ajustes de geometría que el acabado impone a las primitivas del rig. */
export interface GeometryStyle {
  /** Biselado de las cajas, como fracción de su lado menor (0 = arista viva). */
  readonly bevel: number;
  readonly bevelSegments: number;
  /** Cajas redondeadas en lugar de biseladas. */
  readonly rounded: boolean;
  /** Segmentos radiales de cilindros y conos. */
  readonly cylinderSegments: number;
}

export interface Finish {
  readonly id: FinishId;
  /** Nombre visible en la interfaz (nombre accesible del botón del acabado). */
  readonly name: string;
  /** Nombre corto de la etiqueta del botón y de la telemetría (maqueta 05). */
  readonly shortName: string;
  readonly defaultColors: ZoneColors;
  /** Colores de las ranuras que no dependen de las zonas del usuario. */
  readonly fixedSlotColors: Readonly<Record<FixedSlot, string>>;
  /**
   * Zona que tiñe cada ranura cuando no es la habitual (`DEFAULT_SLOT_ZONES`).
   * Por ejemplo, en el neón las piezas de acento son chapa negra como la
   * carrocería y la zona Acento tiñe las aristas de luz.
   */
  readonly slotZones?: Readonly<Partial<Record<ZoneSlot, ColorZone>>>;
  /**
   * Qué cambia cada zona en este acabado, en palabras (se documenta en el
   * README y se comprueba en las pruebas E2E).
   */
  readonly zoneEffects: Readonly<Record<ColorZone, string>>;
  /** Fábrica de materiales: un material nuevo por ranura con su color. */
  createMaterials(colors: SlotColors): MaterialSet;
  readonly geometry: GeometryStyle;
  /**
   * Curva de frenado de las piezas dentro de su ventana temporal. Las curvas
   * con rebote pueden salirse de `[0, 1]` a mitad de camino.
   */
  readonly easing: EasingFn;
  readonly renderer: {
    readonly toneMapping: ToneMapping;
    readonly exposure: number;
    /** Lienzo transparente sobre el fondo CSS `background` (si no, el entorno pone fondo opaco). */
    readonly transparent: boolean;
  };
  readonly camera: {
    readonly fov: number;
    /** Giro horizontal del encuadre normal durante la transformación completa (radianes). */
    readonly sweep: number;
  };
  /** Fondo CSS del escenario, detrás del lienzo. */
  readonly background: string;
  readonly lights: readonly LightSpec[];
  /** Reflejos del entorno, o `null` si el acabado no los usa. */
  readonly environmentMap: EnvironmentMapSpec | null;
  createEnvironment(context: EnvironmentContext): FinishEnvironment;
  readonly effects: FinishEffects;
  readonly overlays: FinishOverlays;
  /** Kit de piezas decorativas por rig (puede estar vacío si la referencia no añade piezas). */
  readonly kits: Readonly<Partial<Record<RigId, readonly KitAddition[]>>>;
  /**
   * Colores del botón del acabado en la interfaz (`--a` y `--b` de los botones
   * de acabado de la maqueta 02). `accent` es además el color de acento de toda
   * la interfaz mientras el acabado está activo.
   */
  readonly ui: {
    readonly accent: string;
    readonly swatch: string;
  };
}

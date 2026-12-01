/**
 * Modelo de datos de los acabados.
 *
 * Un acabado define todo lo visual que no es la forma ni el movimiento de las
 * piezas: materiales por ranura de color, iluminación, entorno, efectos, kit
 * de piezas decorativas y curva de frenado. Los rigs no conocen los acabados;
 * un acabado nuevo no requiere cambios en ningún rig.
 */

import type { Camera, Fog, Material, Object3D, Scene, ToneMapping, WebGLRenderer } from "three";

import type { EasingFn } from "@/lib/easing";
import type { Vec3 } from "@/lib/math";
import type { KitAddition } from "@/lib/rigs/kit";
import type { ColorSlot, RigId } from "@/lib/rigs/types";
import type { TransformState } from "@/lib/transform/state";

export type FinishId = "low-poly-plano";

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

/** Color de cada ranura del rig, ya resuelto. */
export type SlotColors = Readonly<Record<ColorSlot, string>>;

export interface DirectionalShadowSpec {
  readonly mapSize: number;
  readonly camera: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    readonly near: number;
    readonly far: number;
  };
  readonly bias: number;
  readonly normalBias: number;
  readonly radius: number;
}

export type LightSpec =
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
      readonly shadow?: DirectionalShadowSpec;
    };

/** Contexto que recibe un acabado para construir su entorno o su postproceso. */
export interface FinishRenderContext {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera;
}

export interface EnvironmentFrame {
  readonly dt: number;
  readonly elapsed: number;
  readonly progress: number;
  readonly state: TransformState;
}

/** Entorno de un acabado: objetos de la escena y, si se anima, su actualización por fotograma. */
export interface FinishEnvironment {
  readonly object: Object3D;
  readonly fog: Fog | null;
  update?(frame: EnvironmentFrame): void;
  dispose(): void;
}

/** Postproceso: sustituye a `renderer.render(scene, camera)`. */
export interface RenderPipeline {
  render(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export interface SparkStyle {
  readonly color: string;
  readonly size: number;
  readonly speed: number;
  readonly blending: "normal" | "additive";
}

export interface FinishEffects {
  /** Multiplicador de la sacudida de cámara al encajar. */
  readonly shakeMultiplier: number;
  readonly sparks: SparkStyle;
  /** Intensidad máxima de la luz puntual de los ojos. */
  readonly eyeLight: number;
  /**
   * Postproceso opcional. Si se usa un efecto que no borra el lienzo por sí
   * mismo (por ejemplo `OutlineEffect`), el pipeline debe fijar
   * `renderer.autoClear = true`.
   */
  readonly createPipeline?: (context: FinishRenderContext) => RenderPipeline;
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
  /** Nombre visible en la interfaz. */
  readonly name: string;
  readonly defaultColors: ZoneColors;
  /** Colores de las ranuras que no dependen de las zonas del usuario. */
  readonly fixedSlotColors: Readonly<Pick<Record<ColorSlot, string>, "glow" | "tire" | "glass">>;
  /** Fábrica de materiales: un material nuevo para una ranura y un color. */
  createMaterial(slot: ColorSlot, color: string): Material;
  readonly geometry: GeometryStyle;
  /** Curva de frenado de las piezas dentro de su ventana temporal. */
  readonly easing: EasingFn;
  readonly renderer: {
    readonly toneMapping: ToneMapping;
    readonly exposure: number;
    /** Lienzo transparente sobre el fondo CSS `background`. */
    readonly transparent: boolean;
  };
  readonly camera: { readonly fov: number };
  /** Fondo CSS del escenario, detrás del lienzo. */
  readonly background: string;
  readonly lights: readonly LightSpec[];
  createEnvironment(): FinishEnvironment;
  readonly effects: FinishEffects;
  /** Kit de piezas decorativas por rig. */
  readonly kits: Readonly<Partial<Record<RigId, readonly KitAddition[]>>>;
  /** Color de acento de la interfaz y color de texto sobre él. */
  readonly ui: { readonly accent: string; readonly accentForeground: string; readonly foreground: string };
}

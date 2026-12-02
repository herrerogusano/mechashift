/**
 * Recursos de un acabado aplicados a un rig: rig con el kit, materiales por
 * ranura, geometrías, aristas de luz y material de las chispas. Se crea al
 * elegir un acabado y se libera entero al cambiarlo; los colores se cambian en
 * vivo sobre los mismos materiales (`setColors`).
 *
 * El entorno y el postproceso dependen del renderer y los monta el director
 * (`SceneDirector.attach`).
 */

import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  EdgesGeometry,
  LineBasicMaterial,
  NormalBlending,
  PointsMaterial,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
} from "three";

import { createSlotMaterials, resolveSlotColors } from "@/lib/finishes";
import type { EdgeLineColor, EffectAnchors, Finish, MaterialSet, ZoneColors } from "@/lib/finishes/types";
import { applyKit } from "@/lib/rigs/kit";
import type { ColorSlot, Primitive, Rig } from "@/lib/rigs/types";
import { GeometryCache, primitiveKey } from "@/lib/three/geometry";

const SPARK_TEXTURE_SIZE = 64;

function createSparkTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = SPARK_TEXTURE_SIZE;
  canvas.height = SPARK_TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (context) {
    const half = SPARK_TEXTURE_SIZE / 2;
    const gradient = context.createRadialGradient(half, half, 0, half, half, half);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.35, "rgba(255,255,255,.8)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, SPARK_TEXTURE_SIZE, SPARK_TEXTURE_SIZE);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Material con brillo propio (ojos y luces). */
export type EmissiveMaterial = Material & { emissiveIntensity: number };

export function isEmissive(material: Material): material is EmissiveMaterial {
  return "emissiveIntensity" in material && typeof material.emissiveIntensity === "number";
}

/** Color de las aristas de una ranura con unas zonas de color: el de su zona, o el fijo. */
export function edgeLineColor(line: EdgeLineColor, zones: ZoneColors, target: Color = new Color()): Color {
  return target.set(line.zone ? zones[line.zone] : line.color).multiplyScalar(line.boost);
}

/** Aristas de luz (neón): una geometría de aristas por primitiva y un material por ranura. */
export class EdgeLines {
  private readonly geometries = new Map<string, EdgesGeometry>();
  private readonly materials = new Map<ColorSlot, { material: LineBasicMaterial; line: EdgeLineColor }>();

  constructor(
    private readonly finish: Finish,
    private readonly source: GeometryCache,
    zones: ZoneColors = finish.defaultColors,
  ) {
    const spec = finish.effects.edgeLines;
    if (!spec) return;
    for (const [slot, line] of Object.entries(spec.colors) as [ColorSlot, EdgeLineColor][]) {
      const material = new LineBasicMaterial({
        color: edgeLineColor(line, zones),
        toneMapped: false,
        transparent: true,
        opacity: spec.opacity,
      });
      this.materials.set(slot, { material, line });
    }
  }

  /** Material de las aristas de una ranura, o `null` si esa ranura no lleva aristas. */
  material(slot: ColorSlot): LineBasicMaterial | null {
    return this.materials.get(slot)?.material ?? null;
  }

  /** Cambia el color de las aristas que siguen a una zona, sobre los mismos materiales. */
  setColors(zones: ZoneColors): void {
    for (const { material, line } of this.materials.values()) edgeLineColor(line, zones, material.color);
  }

  geometry(primitive: Primitive): BufferGeometry {
    const key = primitiveKey(primitive);
    let geometry = this.geometries.get(key);
    if (!geometry) {
      geometry = new EdgesGeometry(this.source.get(primitive), this.finish.effects.edgeLines?.thresholdAngle);
      this.geometries.set(key, geometry);
    }
    return geometry;
  }

  dispose(): void {
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const { material } of this.materials.values()) material.dispose();
    this.geometries.clear();
    this.materials.clear();
  }
}

export class FinishRuntime {
  /** Rig con el kit decorativo del acabado aplicado. */
  readonly rig: Rig;
  readonly partIds: readonly string[];
  readonly anchors: EffectAnchors;
  readonly materials: Readonly<Record<ColorSlot, Material>>;
  readonly geometries: GeometryCache;
  readonly edges: EdgeLines | null;
  readonly eyeColor: Color;
  readonly eyes: { readonly material: EmissiveMaterial; readonly base: number } | null;
  readonly sparkMaterial: PointsMaterial;
  private readonly materialSet: MaterialSet;
  private disposed = false;

  constructor(
    readonly finish: Finish,
    colors: ZoneColors,
    rig: Rig,
  ) {
    this.rig = applyKit(rig, finish.kits[rig.id] ?? []);
    this.partIds = this.rig.parts.map((part) => part.id);
    this.anchors = { wheels: rig.wheelPartIds, hands: rig.handPartIds, head: rig.headPartId };
    this.materialSet = createSlotMaterials(finish, colors);
    this.materials = this.materialSet.materials;
    this.geometries = new GeometryCache(finish.geometry);
    this.edges = finish.effects.edgeLines ? new EdgeLines(finish, this.geometries, colors) : null;
    this.eyeColor = new Color(colors.lights);
    const eyesMaterial = this.materials.eyes;
    this.eyes = isEmissive(eyesMaterial) ? { material: eyesMaterial, base: eyesMaterial.emissiveIntensity } : null;
    const sparks = finish.effects.sparks;
    this.sparkMaterial = new PointsMaterial({
      size: sparks.size,
      map: createSparkTexture(),
      color: new Color(sparks.color),
      transparent: true,
      depthWrite: false,
      blending: sparks.blending === "additive" ? AdditiveBlending : NormalBlending,
      toneMapped: false,
    });
  }

  /**
   * Aplica unas zonas de color en vivo: cambia el color de los materiales, de
   * las aristas y de la luz de los ojos existentes, sin crear ni liberar nada.
   */
  setColors(colors: ZoneColors): void {
    if (this.disposed) return;
    this.materialSet.setColors(resolveSlotColors(this.finish, colors));
    this.edges?.setColors(colors);
    this.eyeColor.set(colors.lights);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.materialSet.dispose();
    this.geometries.dispose();
    this.edges?.dispose();
    this.sparkMaterial.map?.dispose();
    this.sparkMaterial.dispose();
  }
}

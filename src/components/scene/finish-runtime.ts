/**
 * Recursos de un acabado aplicados a un rig: rig con el kit, materiales por
 * ranura, geometrías, aristas de luz y material de las chispas. Se crea al
 * elegir un acabado (o cambiar sus colores) y se libera entero al cambiarlo.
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

import { createSlotMaterials } from "@/lib/finishes";
import type { Finish, MaterialSet, ZoneColors } from "@/lib/finishes/types";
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

/** Aristas de luz (neón): una geometría de aristas por primitiva y un material por ranura. */
export class EdgeLines {
  private readonly geometries = new Map<string, EdgesGeometry>();
  private readonly materials = new Map<ColorSlot, LineBasicMaterial>();

  constructor(
    private readonly finish: Finish,
    private readonly source: GeometryCache,
  ) {
    const spec = finish.effects.edgeLines;
    if (!spec) return;
    for (const [slot, line] of Object.entries(spec.colors) as [ColorSlot, { color: string; boost: number }][]) {
      this.materials.set(
        slot,
        new LineBasicMaterial({
          color: new Color(line.color).multiplyScalar(line.boost),
          toneMapped: false,
          transparent: true,
          opacity: spec.opacity,
        }),
      );
    }
  }

  /** Material de las aristas de una ranura, o `null` si esa ranura no lleva aristas. */
  material(slot: ColorSlot): LineBasicMaterial | null {
    return this.materials.get(slot) ?? null;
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
    for (const material of this.materials.values()) material.dispose();
    this.geometries.clear();
    this.materials.clear();
  }
}

export class FinishRuntime {
  /** Rig con el kit decorativo del acabado aplicado. */
  readonly rig: Rig;
  readonly partIds: readonly string[];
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
    this.materialSet = createSlotMaterials(finish, colors);
    this.materials = this.materialSet.materials;
    this.geometries = new GeometryCache(finish.geometry);
    this.edges = finish.effects.edgeLines ? new EdgeLines(finish, this.geometries) : null;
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

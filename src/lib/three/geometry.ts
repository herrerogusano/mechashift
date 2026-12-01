/**
 * Geometrías de las primitivas del rig según el estilo de geometría del
 * acabado, con caché para reutilizarlas entre piezas.
 */

import { BoxGeometry, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Shape } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { GeometryStyle } from "@/lib/finishes/types";
import type { Primitive } from "@/lib/rigs/types";

/** Margen que evita que el bisel se coma por completo una cara. */
const BEVEL_MARGIN = 0.002;
/** Radio de las cajas redondeadas, como fracción del lado menor. */
const ROUNDED_RADIUS = 0.32;
const ROUNDED_SEGMENTS = 3;

/** Caja con chaflán de tamaño `bevel` (extrusión de un rectángulo con bisel de un segmento). */
function chamferBox(width: number, height: number, depth: number, bevel: number, segments: number): BufferGeometry {
  const b = Math.min(bevel, width / 2 - BEVEL_MARGIN, height / 2 - BEVEL_MARGIN, depth / 2 - BEVEL_MARGIN);
  const x = width / 2 - b;
  const y = height / 2 - b;
  const s = new Shape();
  s.moveTo(-x, -y);
  s.lineTo(x, -y);
  s.lineTo(x, y);
  s.lineTo(-x, y);
  s.lineTo(-x, -y);
  const g = new ExtrudeGeometry(s, {
    depth: depth - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: segments,
    steps: 1,
    curveSegments: 1,
  });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return g;
}

export function createPrimitiveGeometry(primitive: Primitive, style: GeometryStyle): BufferGeometry {
  switch (primitive.kind) {
    case "box": {
      const { width, height, depth } = primitive;
      const m = Math.min(width, height, depth);
      if (style.rounded) return new RoundedBoxGeometry(width, height, depth, ROUNDED_SEGMENTS, m * ROUNDED_RADIUS);
      if (style.bevel > 0) return chamferBox(width, height, depth, m * style.bevel, style.bevelSegments);
      return new BoxGeometry(width, height, depth);
    }
    case "cylinder":
      return new CylinderGeometry(primitive.radius, primitive.radius, primitive.height, style.cylinderSegments, 1);
    case "pyramid":
      return new CylinderGeometry(0, primitive.radius, primitive.height, 4, 1);
    case "prism3":
      return new CylinderGeometry(primitive.radius, primitive.radius, primitive.height, 3, 1);
    case "cone":
      return new CylinderGeometry(
        primitive.radiusTop,
        primitive.radiusBottom,
        primitive.height,
        style.cylinderSegments,
        1,
      );
  }
}

export function primitiveKey(primitive: Primitive): string {
  switch (primitive.kind) {
    case "box":
      return `box|${primitive.width}|${primitive.height}|${primitive.depth}`;
    case "cylinder":
    case "pyramid":
    case "prism3":
      return `${primitive.kind}|${primitive.radius}|${primitive.height}`;
    case "cone":
      return `cone|${primitive.radiusTop}|${primitive.radiusBottom}|${primitive.height}`;
  }
}

/** Caché de geometrías para un estilo: una geometría por primitiva distinta. */
export class GeometryCache {
  private readonly cache = new Map<string, BufferGeometry>();

  constructor(private readonly style: GeometryStyle) {}

  get(primitive: Primitive): BufferGeometry {
    const key = primitiveKey(primitive);
    let geometry = this.cache.get(key);
    if (!geometry) {
      geometry = createPrimitiveGeometry(primitive, this.style);
      this.cache.set(key, geometry);
    }
    return geometry;
  }

  get size(): number {
    return this.cache.size;
  }

  dispose(): void {
    for (const geometry of this.cache.values()) geometry.dispose();
    this.cache.clear();
  }
}

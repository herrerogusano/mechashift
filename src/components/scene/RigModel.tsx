"use client";

import type { Group, Material } from "three";

import type { GeometryCache } from "@/lib/three/geometry";
import type { ColorSlot, Rig } from "@/lib/rigs/types";

/** Longitud de los ejes de diagnóstico de cada pieza. */
const DEBUG_AXES_SIZE = 0.6;

interface RigModelProps {
  readonly rig: Rig;
  readonly materials: Readonly<Record<ColorSlot, Material>>;
  readonly geometries: GeometryCache;
  readonly showAxes: boolean;
  /** Recibe el grupo de cada pieza para que la escena le aplique su pose. */
  readonly registerPart: (id: string, group: Group | null) => void;
}

/**
 * Dibuja las piezas de un rig: un grupo por pieza con sus mallas. Las poses no
 * se fijan aquí; la escena las aplica en cada fotograma con `poseAt`.
 */
export function RigModel({ rig, materials, geometries, showAxes, registerPart }: RigModelProps) {
  return (
    <>
      {rig.parts.map((part) => (
        <group
          key={part.id}
          name={part.id}
          ref={(group) => {
            registerPart(part.id, group);
            return () => registerPart(part.id, null);
          }}
          position={part.vehicle.position}
          rotation={part.vehicle.rotation}
          scale={part.vehicle.scale}
        >
          {part.shapes.map((s, index) => (
            <mesh
              key={index}
              geometry={geometries.get(s.primitive)}
              material={materials[s.slot ?? part.slot]}
              position={s.offset ?? [0, 0, 0]}
              rotation={s.rotation ?? [0, 0, 0]}
              scale={s.scale ?? [1, 1, 1]}
              castShadow
              receiveShadow
            />
          ))}
          {showAxes ? <axesHelper args={[DEBUG_AXES_SIZE]} /> : null}
        </group>
      ))}
    </>
  );
}

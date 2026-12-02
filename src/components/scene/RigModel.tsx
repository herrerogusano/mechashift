"use client";

import type { Group } from "three";

import { DETAIL_MESH_FLAG } from "@/lib/finishes/shared";

import type { FinishRuntime } from "./finish-runtime";

/** Longitud de los ejes de diagnóstico de cada pieza. */
const DEBUG_AXES_SIZE = 0.6;

interface RigModelProps {
  /** Rig con el kit, materiales, geometrías y aristas del acabado activo. */
  readonly runtime: FinishRuntime;
  readonly showAxes: boolean;
  /** Recibe el grupo de cada pieza para que la escena le aplique su pose. */
  readonly registerPart: (id: string, group: Group | null) => void;
}

/**
 * Dibuja las piezas de un rig: un grupo por pieza con sus mallas (y, si el
 * acabado las tiene, sus aristas de luz). Las poses no se fijan aquí; la
 * escena las aplica en cada fotograma con `poseAt`.
 */
export function RigModel({ runtime, showAxes, registerPart }: RigModelProps) {
  const { rig, materials, geometries, edges } = runtime;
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
          {part.shapes.map((s, index) => {
            const slot = s.slot ?? part.slot;
            const edgeMaterial = edges?.material(slot) ?? null;
            return (
              <mesh
                key={index}
                geometry={geometries.get(s.primitive)}
                material={materials[slot]}
                position={s.offset ?? [0, 0, 0]}
                rotation={s.rotation ?? [0, 0, 0]}
                scale={s.scale ?? [1, 1, 1]}
                castShadow
                receiveShadow
                // La primera malla es el cuerpo de la pieza; las demás, detalles.
                userData={{ [DETAIL_MESH_FLAG]: index > 0 }}
              >
                {edges && edgeMaterial ? (
                  <lineSegments geometry={edges.geometry(s.primitive)} material={edgeMaterial} />
                ) : null}
              </mesh>
            );
          })}
          {showAxes ? <axesHelper args={[DEBUG_AXES_SIZE]} /> : null}
        </group>
      ))}
    </>
  );
}

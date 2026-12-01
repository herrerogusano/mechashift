"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Group, PointLight } from "three";

import type { Finish, ZoneColors } from "@/lib/finishes/types";
import type { Rig } from "@/lib/rigs/types";

import { FinishLights } from "./FinishLights";
import { RigModel } from "./RigModel";
import { SceneDirector } from "./scene-director";
import type { TransformController } from "./transform-controller";

/** Luz de los ojos: alcance y caída. */
const EYE_LIGHT_DISTANCE = 3;
const EYE_LIGHT_DECAY = 2;
/**
 * Prioridad del bucle: mayor que 0 hace que esta escena se encargue del render
 * (necesario para la sacudida de cámara y el postproceso de los acabados).
 */
const RENDER_PRIORITY = 1;

interface TransformSceneProps {
  readonly controller: TransformController;
  readonly finish: Finish;
  readonly colors: ZoneColors;
  readonly rig: Rig;
  /** Diagnóstico: ejes de las piezas, sin giro automático ni balanceo. */
  readonly debug: boolean;
  readonly reducedMotion: boolean;
  /** Se llama una vez, cuando el primer fotograma ya está en el lienzo. */
  readonly onFirstFrame: () => void;
  /** Se llama en cada fotograma con el progreso dibujado. */
  readonly onProgressFrame?: (progress: number) => void;
}

/**
 * Escena de la transformación: rig, luces y entorno del acabado, cámara con
 * órbita del usuario y trayectoria épica, efectos de encaje y render.
 */
export function TransformScene({
  controller,
  finish,
  colors,
  rig,
  debug,
  reducedMotion,
  onFirstFrame,
  onProgressFrame,
}: TransformSceneProps) {
  const get = useThree((s) => s.get);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);

  const director = useMemo(
    () => new SceneDirector(controller, { finish, colors, rig }),
    [controller, finish, colors, rig],
  );
  useEffect(() => () => director.dispose(), [director]);
  useEffect(() => director.setFlags({ debug, reducedMotion }), [director, debug, reducedMotion]);
  useEffect(() => director.mount(get()), [director, get]);
  useEffect(() => director.setSize(width, height), [director, width, height]);

  const setRigGroup = useCallback((group: Group | null) => director.setRigGroup(group), [director]);
  const setHeadLight = useCallback((light: PointLight | null) => director.setHeadLight(light), [director]);
  const registerPart = useCallback(
    (id: string, group: Group | null) => director.registerPart(id, group),
    [director],
  );

  const rendered = useRef(false);
  useFrame((state, delta) => {
    const progress = director.frame(state, delta, state.clock.elapsedTime);
    if (!rendered.current) {
      rendered.current = true;
      onFirstFrame();
    }
    onProgressFrame?.(progress);
  }, RENDER_PRIORITY);

  return (
    <>
      <FinishLights lights={finish.lights} />
      <group ref={setRigGroup} name="rig">
        <RigModel
          rig={director.rig}
          materials={director.materials}
          geometries={director.geometries}
          showAxes={debug}
          registerPart={registerPart}
        />
      </group>
      <pointLight
        ref={setHeadLight}
        color={director.eyeColor}
        intensity={0}
        distance={EYE_LIGHT_DISTANCE}
        decay={EYE_LIGHT_DECAY}
      />
      <points geometry={director.sparkGeometry} material={director.sparkMaterial} frustumCulled={false} />
    </>
  );
}

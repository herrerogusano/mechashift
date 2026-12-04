"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import type { Group, PointLight } from "three";

import type { Finish, FinishId, ZoneColors } from "@/lib/finishes/types";
import type { Rig, RigId } from "@/lib/rigs/types";
import type { SafeArea } from "@/lib/scene/framing";
import type { QualityLevel } from "@/lib/scene/quality";

import { FinishLights } from "./FinishLights";
import { FinishRuntime } from "./finish-runtime";
import { GpuReadyProbe } from "./gpu-ready";
import { RigModel } from "./RigModel";
import { SceneDirector, type ScreenBounds, type ScreenPoint } from "./scene-director";
import type { TransformController } from "./transform-controller";

/** Luz de los ojos: alcance y caída. */
const EYE_LIGHT_DISTANCE = 3;
const EYE_LIGHT_DECAY = 2;
/**
 * Prioridad del bucle: mayor que 0 hace que esta escena se encargue del render
 * (necesario para la sacudida de cámara y el postproceso de los acabados).
 */
const RENDER_PRIORITY = 1;
/** Cada cuántos fotogramas se informa de la memoria de GPU en diagnóstico. */
const GPU_INFO_EVERY_FRAMES = 5;

/** Recursos de GPU vivos y coste del último fotograma según `renderer.info` (diagnóstico). */
export interface GpuInfo {
  readonly geometries: number;
  readonly textures: number;
  readonly programs: number;
  /** Llamadas de dibujo del último fotograma, sumando todas las pasadas. */
  readonly calls: number;
  /** Triángulos del último fotograma, sumando todas las pasadas. */
  readonly triangles: number;
  /** Vehículo del rig dibujado en ese fotograma. */
  readonly vehicle: RigId;
}

interface TransformSceneProps {
  readonly controller: TransformController;
  readonly finish: Finish;
  readonly colors: ZoneColors;
  readonly rig: Rig;
  readonly quality: QualityLevel;
  /** Diagnóstico: ejes de las piezas, sin giro automático, balanceo ni animación del entorno. */
  readonly debug: boolean;
  /** Diagnóstico: dibujar los ejes de las piezas (solo con `debug`). */
  readonly showAxes: boolean;
  readonly reducedMotion: boolean;
  /**
   * Zona del lienzo que dejan libre la barra inferior y la telemetría en
   * pantallas compactas; el rig se encaja en ella (ver `SafeArea`). `null` en
   * escritorio: la proyección del diseño.
   */
  readonly safeArea: SafeArea | null;
  /**
   * Se llama cuando la GPU ha terminado el primer fotograma de un acabado
   * (incluida la compilación de sus shaders), no solo cuando se ha encolado.
   */
  readonly onReady: (finishId: FinishId) => void;
  /** Se llama en cada fotograma con el progreso dibujado. */
  readonly onProgressFrame?: (progress: number) => void;
  /** Diagnóstico: recursos de GPU vivos, cada pocos fotogramas. */
  readonly onGpuInfo?: (info: GpuInfo) => void;
  /**
   * Diagnóstico: caja del rig en pantalla, cada pocos fotogramas, con el
   * progreso del fotograma en que se midió (una muestra tomada antes de
   * terminar la ida no es la del plano final) y el centro de la plataforma en
   * pantalla.
   */
  readonly onRigBounds?: (bounds: ScreenBounds, progress: number, platform: ScreenPoint) => void;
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
  quality,
  debug,
  showAxes,
  reducedMotion,
  safeArea,
  onReady,
  onProgressFrame,
  onGpuInfo,
  onRigBounds,
}: TransformSceneProps) {
  const get = useThree((s) => s.get);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);

  const director = useMemo(() => new SceneDirector(controller), [controller]);
  useEffect(() => () => director.dispose(), [director]);
  useEffect(() => director.setFlags({ debug, reducedMotion }), [director, debug, reducedMotion]);
  useEffect(() => director.setSafeArea(safeArea), [director, safeArea]);
  useEffect(() => director.mount(get()), [director, get]);

  // Recursos del acabado: se crean al elegirlo (con sus colores por defecto) y se liberan al
  // cambiarlo. Los colores del usuario se aplican en vivo sobre los mismos materiales.
  const runtime = useMemo(() => new FinishRuntime(finish, finish.defaultColors, rig), [finish, rig]);
  useLayoutEffect(() => runtime.setColors(colors), [runtime, colors]);
  useEffect(() => {
    const detach = director.attach(runtime, get(), quality);
    return () => {
      detach();
      runtime.dispose();
    };
  }, [director, runtime, get, quality]);
  useEffect(() => director.setSize(get().gl, width, height), [director, get, width, height]);

  const setRigGroup = useCallback((group: Group | null) => director.setRigGroup(group), [director]);
  const setHeadLight = useCallback((light: PointLight | null) => director.setHeadLight(light), [director]);
  const registerPart = useCallback(
    (id: string, group: Group | null) => director.registerPart(id, group),
    [director],
  );

  // Una sonda por acabado: cada uno compila sus shaders la primera vez que se dibuja.
  const gpuReady = useMemo(() => ({ probe: new GpuReadyProbe(), finishId: finish.id }), [finish.id]);
  useEffect(() => () => gpuReady.probe.dispose(get().gl.getContext()), [gpuReady, get]);
  const frameCount = useRef(0);
  useFrame((state, delta) => {
    const progress = director.frame(state, delta, state.clock.elapsedTime);
    if (gpuReady.probe.afterRender(state.gl.getContext())) onReady(gpuReady.finishId);
    onProgressFrame?.(progress);
    frameCount.current += 1;
    if (onRigBounds && frameCount.current % GPU_INFO_EVERY_FRAMES === 0) {
      const bounds = director.rigScreenBounds(state.camera);
      if (bounds) onRigBounds(bounds, progress, director.platformScreenPoint(state.camera));
    }
    if (onGpuInfo && frameCount.current % GPU_INFO_EVERY_FRAMES === 0) {
      const { memory, programs, render } = state.gl.info;
      onGpuInfo({
        geometries: memory.geometries,
        textures: memory.textures,
        programs: programs?.length ?? 0,
        calls: render.calls,
        triangles: render.triangles,
        vehicle: runtime.rig.id,
      });
    }
  }, RENDER_PRIORITY);

  return (
    <>
      <FinishLights finishId={finish.id} lights={finish.lights} quality={quality} />
      <group ref={setRigGroup} name="rig">
        <RigModel runtime={runtime} showAxes={debug && showAxes} registerPart={registerPart} />
      </group>
      <pointLight
        ref={setHeadLight}
        color={runtime.eyeColor}
        intensity={0}
        distance={EYE_LIGHT_DISTANCE}
        decay={EYE_LIGHT_DECAY}
      />
      <points geometry={director.sparkGeometry} material={runtime.sparkMaterial} frustumCulled={false} />
    </>
  );
}

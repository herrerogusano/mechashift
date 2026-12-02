"use client";

import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

import { FINISH_CUES, reducedMotionCues, revertCues, transformCues } from "@/lib/audio/cues";
import { SoundEngine } from "@/lib/audio/engine";
import { getFinish, nextFinishId, parseFinishId, type FinishId } from "@/lib/finishes";
import type { ColorZone, ZoneColors } from "@/lib/finishes/types";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";
import { initialCamera } from "@/lib/scene/framing";
import { qualityLevel, renderPixelRatio, type DisplayInfo, type QualityLevel } from "@/lib/scene/quality";
import { isMoving, type TransformState } from "@/lib/transform/state";
import { serializeZoneColors, withZoneColor } from "@/lib/ui/colors";
import { accentTextOnGlass, readableTextOn } from "@/lib/ui/contrast";
import { blockingSelectorFor, shortcutFor, SHORTCUT_KEYS } from "@/lib/ui/shortcuts";
import { DEFAULT_VEHICLE_ID, isVehicleAvailable, rigFor, vehicleAt, type VehicleId } from "@/lib/vehicles";
import type { WebGLStatus } from "@/lib/webgl";

import { ColorControls } from "../ui/ColorControls";
import { SoundToggle } from "../ui/SoundToggle";
import { Telemetry } from "../ui/Telemetry";
import { VehicleSelector } from "../ui/VehicleSelector";
import { useDebugFlag, useFinishParam, useQualityParam, useReducedMotion, useWebGLSupport } from "./client-flags";
import { DebugPanel } from "./DebugPanel";
import { FinishBackOverlay, FinishFrontOverlay } from "./FinishOverlays";
import { FinishSelect } from "./FinishSelect";
import { REDUCED_FADE_OUT, TransformController } from "./transform-controller";
import { TransformScene, type GpuInfo } from "./TransformScene";

const BUTTON_LABEL: Readonly<Record<TransformState, string>> = {
  vehicle: "Transformar",
  transforming: "Volver",
  robot: "Volver",
  reverting: "Transformar",
};

/** Plano de corte cercano y lejano de la cámara. */
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 300;

function closestMatch(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

function formatProgress(progress: number): string {
  return progress.toFixed(3).replace(".", ",");
}

function formatGpuInfo(info: GpuInfo): string {
  return (
    `Memoria de GPU: ${info.geometries} geometrías · ${info.textures} texturas · ${info.programs} programas. ` +
    `Último fotograma: ${info.calls} llamadas · ${info.triangles} triángulos`
  );
}

function currentDisplay(): DisplayInfo {
  return {
    devicePixelRatio: window.devicePixelRatio,
    width: window.innerWidth,
    height: window.innerHeight,
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
  };
}

/** Colores elegidos por el usuario para un acabado; al cambiar de acabado se vuelve a los suyos. */
interface CustomColors {
  readonly finishId: FinishId;
  readonly colors: ZoneColors;
}

/**
 * Pantalla principal (maqueta 05): lienzo 3D a pantalla completa con paneles
 * de cristal neutro (telemetría, sonido, vehículo, acabado, colores y botón
 * Transformar/Volver), atajos de teclado y, con `?debug=1`, el panel de
 * diagnóstico.
 *
 * Expone en el contenedor:
 * - `data-transform-state` (`vehicle | transforming | robot | reverting`),
 * - `data-vehicle`, `data-finish` y `data-colors` (los cuatro hexadecimales
 *   `#RRGGBB` de carrocería, detalles, acento y luces, separados por comas),
 * - `data-webgl` (`pending | ready | unsupported`), `data-finish-ready`
 *   (`true` cuando la GPU ha terminado el primer fotograma del acabado activo)
 *   y `data-quality`,
 * - la variable CSS `--accent` con el acento del acabado activo.
 */
export function TransformStage() {
  const webglSupport = useWebGLSupport();
  const debug = useDebugFlag();
  const reducedMotion = useReducedMotion();
  const finishParam = useFinishParam();
  const qualityParam = useQualityParam();

  // El acabado inicial sale de `?finish=` (un id desconocido cae en el de por defecto);
  // después manda la elección del usuario.
  const [chosenFinishId, setChosenFinishId] = useState<FinishId | null>(null);
  const finishId = chosenFinishId ?? parseFinishId(finishParam);
  const finish = getFinish(finishId);

  const [customColors, setCustomColors] = useState<CustomColors | null>(null);
  const colors = customColors?.finishId === finishId ? customColors.colors : finish.defaultColors;

  const [vehicleId, setVehicleId] = useState<VehicleId>(DEFAULT_VEHICLE_ID);
  const rig = rigFor(vehicleId);

  const [controller] = useState(() => new TransformController());
  useEffect(() => {
    controller.setReducedMotion(reducedMotion);
  }, [controller, reducedMotion]);
  useEffect(() => () => controller.dispose(), [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, () => "vehicle" as const);
  // El acabado y el vehículo no cambian con las piezas en movimiento.
  const locked = isMoving(state);

  const [sound] = useState(() => new SoundEngine());
  const [soundOn, setSoundOn] = useState(false);
  useEffect(() => () => sound.dispose(), [sound]);

  const [transformCount, setTransformCount] = useState(0);

  // `data-webgl="ready"` cuando la GPU ha completado el primer fotograma (ver `gpu-ready.ts`);
  // `data-finish-ready` cuando lo ha completado con el acabado activo.
  const [readyFinishId, setReadyFinishId] = useState<FinishId | null>(null);
  const [hasRendered, setHasRendered] = useState(false);
  const handleReady = useCallback((id: FinishId) => {
    setHasRendered(true);
    setReadyFinishId(id);
  }, []);

  const changeFinish = useCallback(
    (id: FinishId) => {
      if (id === finishId || isMoving(controller.getState())) return;
      setChosenFinishId(id);
      sound.playOneShot(FINISH_CUES);
    },
    [controller, finishId, sound],
  );

  const changeVehicle = useCallback(
    (id: VehicleId) => {
      if (!isVehicleAvailable(id) || isMoving(controller.getState())) return;
      setVehicleId(id);
    },
    [controller],
  );

  const changeZone = useCallback(
    (zone: ColorZone, value: string) => {
      setCustomColors({ finishId, colors: withZoneColor(colors, zone, value) });
    },
    [finishId, colors],
  );

  const applyPalette = useCallback((next: ZoneColors) => setCustomColors({ finishId, colors: next }), [finishId]);

  const toggleSound = useCallback(() => {
    // Dentro del gesto del usuario: el `AudioContext` se crea aquí la primera vez.
    const next = !sound.enabled;
    sound.setEnabled(next);
    setSoundOn(next);
  }, [sound]);

  const fadeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLSpanElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
  const gpuRef = useRef<HTMLParagraphElement>(null);
  const lastShownProgress = useRef(-1);

  // Fundido de movimiento reducido, destello al encajar, contador y sonido.
  useEffect(
    () =>
      controller.on({
        start(target) {
          if (!sound.enabled) return;
          const windows = rig.parts.map((part) => part.window);
          const from = controller.progress;
          if (controller.reducedMotion) sound.playSequence(reducedMotionCues(target, REDUCED_FADE_OUT));
          else sound.playSequence(target === 1 ? transformCues(windows, from) : revertCues(windows, from));
        },
        seek() {
          sound.stopScheduled();
        },
        fade(opacity) {
          if (fadeRef.current) fadeRef.current.style.opacity = String(opacity);
        },
        complete(target) {
          if (target === 1) setTransformCount((count) => count + 1);
          const flash = flashRef.current;
          if (target !== 1 || controller.reducedMotion || !flash) return;
          gsap.fromTo(
            flash,
            { opacity: EPIC_RHYTHM.flash.peakOpacity },
            { opacity: 0, duration: EPIC_RHYTHM.flash.duration, ease: EPIC_RHYTHM.flash.ease },
          );
        },
      }),
    [controller, sound, rig],
  );

  // Atajos: 1–4 (vehículo), A (siguiente acabado), M (sonido) y barra espaciadora.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    const action = shortcutFor(event);
    if (!action || closestMatch(event.target, blockingSelectorFor(action))) return;
    event.preventDefault();
    if (event.repeat) return;
    switch (action.kind) {
      case "transform":
        controller.toggle();
        return;
      case "vehicle": {
        const id = vehicleAt(action.index);
        if (id) changeVehicle(id);
        return;
      }
      case "next-finish":
        changeFinish(nextFinishId(finishId));
        return;
      case "toggle-sound":
        toggleSound();
        return;
    }
  });
  useEffect(() => {
    if (webglSupport === false) return;
    const onKeyDown = (event: KeyboardEvent) => onShortcut(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [webglSupport]);

  const handleProgressFrame = useCallback(
    (progress: number) => {
      if (progress === lastShownProgress.current) return;
      lastShownProgress.current = progress;
      if (progressBarRef.current) progressBarRef.current.style.transform = `scaleX(${progress})`;
      if (!debug) return;
      if (sliderRef.current && document.activeElement !== sliderRef.current) {
        sliderRef.current.value = String(progress);
      }
      if (outputRef.current) outputRef.current.textContent = formatProgress(progress);
    },
    [debug],
  );

  const handleGpuInfo = useCallback((info: GpuInfo) => {
    const element = gpuRef.current;
    if (!element) return;
    element.textContent = formatGpuInfo(info);
    element.dataset.geometries = String(info.geometries);
    element.dataset.textures = String(info.textures);
    element.dataset.programs = String(info.programs);
    element.dataset.calls = String(info.calls);
    element.dataset.triangles = String(info.triangles);
  }, []);

  const handleSeek = useCallback((progress: number) => controller.seek(progress), [controller]);

  const { dpr, quality } = useMemo((): { dpr: number; quality: QualityLevel } => {
    if (webglSupport !== true) return { dpr: 1, quality: "high" };
    const display = currentDisplay();
    // Solo en diagnóstico se puede forzar la calidad (para medir el coste de los efectos).
    const forced = debug ? qualityParam : null;
    return { dpr: renderPixelRatio(display), quality: forced ?? qualityLevel(display) };
  }, [webglSupport, debug, qualityParam]);

  const accentStyle = useMemo(
    () =>
      ({
        background: finish.background,
        "--accent": finish.ui.accent,
        "--accent-ink": readableTextOn(finish.ui.accent),
        "--accent-text": accentTextOnGlass(finish.ui.accent),
      }) as CSSProperties,
    [finish],
  );

  let status: WebGLStatus = "pending";
  if (webglSupport === false) status = "unsupported";
  else if (webglSupport === true && hasRendered) status = "ready";

  const [camX, camY, camZ] = initialCamera().position;
  const controlsVisible = webglSupport !== false;

  return (
    <div
      data-testid="scene"
      data-transform-state={state}
      data-webgl={status}
      data-vehicle={vehicleId}
      data-finish={finish.id}
      data-finish-ready={readyFinishId === finish.id ? "true" : "false"}
      data-colors={serializeZoneColors(colors)}
      data-sound={soundOn ? "on" : "off"}
      data-quality={quality}
      className="hud-stage fixed inset-0 h-dvh w-full select-none overflow-hidden"
      style={accentStyle}
    >
      <FinishBackOverlay overlays={finish.overlays} state={state} reducedMotion={reducedMotion} />
      <div ref={fadeRef} className="absolute inset-0">
        {webglSupport === true ? (
          <Canvas
            shadows="percentage"
            dpr={dpr}
            camera={{ fov: finish.camera.fov, near: CAMERA_NEAR, far: CAMERA_FAR, position: [camX, camY, camZ] }}
            gl={{
              antialias: true,
              // Siempre con canal alfa: los acabados transparentes dejan ver el fondo CSS y los
              // opacos ponen fondo a la escena. Así se cambia de acabado sin crear otro contexto.
              alpha: true,
              // Solo en diagnóstico: permite leer los píxeles del lienzo en cualquier momento
              // (pruebas E2E) sin el coste de conservar el búfer en producción.
              preserveDrawingBuffer: debug,
              powerPreference: "high-performance",
            }}
            role="img"
            aria-label="Escena 3D: un coche low-poly que se transforma en robot"
          >
            <TransformScene
              controller={controller}
              finish={finish}
              colors={colors}
              rig={rig}
              quality={quality}
              debug={debug}
              reducedMotion={reducedMotion}
              onReady={handleReady}
              onProgressFrame={handleProgressFrame}
              onGpuInfo={debug ? handleGpuInfo : undefined}
            />
          </Canvas>
        ) : null}
      </div>

      <FinishFrontOverlay overlays={finish.overlays} controller={controller} reducedMotion={reducedMotion} />

      <div
        ref={flashRef}
        data-testid="flash"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: EPIC_RHYTHM.flash.background, opacity: 0 }}
      />

      {webglSupport === false ? (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <p role="alert" className="max-w-md rounded-xl bg-white/85 p-5 text-center text-base text-[#2b2118]">
            Tu navegador no admite WebGL 2, necesario para mostrar la escena 3D. Prueba con un navegador
            actualizado o activa la aceleración gráfica.
          </p>
        </div>
      ) : null}

      <header className="hud-top">
        <h1 className="hud-glass hud-logo">
          Mecha<b>Shift</b>
        </h1>
      </header>

      {controlsVisible ? (
        <>
          <Telemetry
            state={state}
            transformCount={transformCount}
            finishName={finish.shortName}
            progressRef={progressBarRef}
          />
          <div className="hud-tools">
            <SoundToggle enabled={soundOn} onToggle={toggleSound} />
          </div>
          <div className="hud-bottom">
            <VehicleSelector value={vehicleId} isAvailable={isVehicleAvailable} onChange={changeVehicle} />
            <div className="hud-dock">
              <FinishSelect value={finish.id} onChange={changeFinish} disabled={locked} />
              <span className="hud-sep" aria-hidden="true" />
              <ColorControls colors={colors} onZoneChange={changeZone} onPalette={applyPalette} />
              <button
                type="button"
                className="hud-go"
                aria-keyshortcuts={SHORTCUT_KEYS.transform}
                onClick={() => controller.toggle()}
              >
                {BUTTON_LABEL[state]}
              </button>
            </div>
          </div>
          <p className="hud-hint">Arrastra para girar · rueda para acercar</p>
        </>
      ) : null}

      {debug ? <DebugPanel sliderRef={sliderRef} outputRef={outputRef} gpuRef={gpuRef} onSeek={handleSeek} /> : null}
    </div>
  );
}

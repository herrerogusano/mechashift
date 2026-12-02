"use client";

import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { getFinish, nextFinishId, parseFinishId, type FinishId } from "@/lib/finishes";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";
import { CAR_RIG } from "@/lib/rigs/car";
import { initialCamera } from "@/lib/scene/framing";
import { qualityLevel, renderPixelRatio, type DisplayInfo, type QualityLevel } from "@/lib/scene/quality";
import { isMoving, type TransformState } from "@/lib/transform/state";
import type { WebGLStatus } from "@/lib/webgl";

import { useDebugFlag, useFinishParam, useQualityParam, useReducedMotion, useWebGLSupport } from "./client-flags";
import { DebugPanel } from "./DebugPanel";
import { FinishBackOverlay, FinishFrontOverlay } from "./FinishOverlays";
import { FinishSelect } from "./FinishSelect";
import { TransformController } from "./transform-controller";
import { TransformScene, type GpuInfo } from "./TransformScene";

const STATE_LABEL: Readonly<Record<TransformState, string>> = {
  vehicle: "Vehículo",
  transforming: "Transformando…",
  robot: "Robot",
  reverting: "Volviendo…",
};

const BUTTON_LABEL: Readonly<Record<TransformState, string>> = {
  vehicle: "Transformar",
  transforming: "Volver",
  robot: "Volver",
  reverting: "Transformar",
};

/** Plano de corte cercano y lejano de la cámara. */
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 300;

/** Elementos que ya reaccionan a la barra espaciadora por sí mismos. */
const SPACE_HANDLED_SELECTOR =
  'button, a[href], input, select, textarea, summary, [contenteditable="true"], [role="button"], [role="slider"], [role="checkbox"], [role="switch"]';

/** Elementos en los que una letra se escribe o selecciona una opción (no es un atajo). */
const TYPING_SELECTOR = 'input, select, textarea, [contenteditable="true"]';

/** Tecla que pasa al siguiente acabado. */
const NEXT_FINISH_KEY = "a";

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

/**
 * Escenario principal: lienzo 3D a pantalla completa con el coche, controles
 * provisionales para transformar y elegir acabado y, con `?debug=1`, el panel
 * de diagnóstico.
 *
 * Expone en el contenedor:
 * - `data-transform-state` (`vehicle | transforming | robot | reverting`),
 * - `data-webgl` (`pending | ready | unsupported`),
 * - `data-finish` (id del acabado activo) y `data-finish-ready` (`true` cuando
 *   la GPU ha terminado el primer fotograma de ese acabado).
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
  const colors = finish.defaultColors;

  const [controller] = useState(() => new TransformController());
  useEffect(() => {
    controller.setReducedMotion(reducedMotion);
  }, [controller, reducedMotion]);
  useEffect(() => () => controller.dispose(), [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, () => "vehicle" as const);
  // El acabado no cambia con las piezas en movimiento: el selector y la tecla A se bloquean.
  const finishLocked = isMoving(state);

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
      if (isMoving(controller.getState())) return;
      setChosenFinishId(id);
    },
    [controller],
  );
  // Acabado activo para el atajo de teclado, que se registra una sola vez.
  const finishIdRef = useRef(finishId);
  useEffect(() => {
    finishIdRef.current = finishId;
  }, [finishId]);

  const fadeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
  const gpuRef = useRef<HTMLParagraphElement>(null);
  const lastShownProgress = useRef(-1);

  // Fundido de movimiento reducido y destello al encajar.
  useEffect(
    () =>
      controller.on({
        fade(opacity) {
          if (fadeRef.current) fadeRef.current.style.opacity = String(opacity);
        },
        complete(target) {
          const flash = flashRef.current;
          if (target !== 1 || controller.reducedMotion || !flash) return;
          gsap.fromTo(
            flash,
            { opacity: EPIC_RHYTHM.flash.peakOpacity },
            { opacity: 0, duration: EPIC_RHYTHM.flash.duration, ease: EPIC_RHYTHM.flash.ease },
          );
        },
      }),
    [controller],
  );

  // Atajos: barra espaciadora (transforma o vuelve) y A (siguiente acabado).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === "Space" || event.key === " ") {
        if (closestMatch(event.target, SPACE_HANDLED_SELECTOR)) return;
        event.preventDefault();
        if (!event.repeat) controller.toggle();
        return;
      }
      if (event.key.toLowerCase() === NEXT_FINISH_KEY) {
        if (event.repeat || closestMatch(event.target, TYPING_SELECTOR)) return;
        event.preventDefault();
        changeFinish(nextFinishId(finishIdRef.current));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [controller, changeFinish]);

  const handleProgressFrame = useCallback((progress: number) => {
    if (progress === lastShownProgress.current) return;
    lastShownProgress.current = progress;
    if (sliderRef.current && document.activeElement !== sliderRef.current) {
      sliderRef.current.value = String(progress);
    }
    if (outputRef.current) outputRef.current.textContent = formatProgress(progress);
  }, []);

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

  let status: WebGLStatus = "pending";
  if (webglSupport === false) status = "unsupported";
  else if (webglSupport === true && hasRendered) status = "ready";

  const [camX, camY, camZ] = initialCamera().position;

  return (
    <div
      data-testid="scene"
      data-transform-state={state}
      data-webgl={status}
      data-finish={finish.id}
      data-finish-ready={readyFinishId === finish.id ? "true" : "false"}
      data-quality={quality}
      className="fixed inset-0 h-dvh w-full select-none overflow-hidden"
      style={{ background: finish.background, color: finish.ui.foreground }}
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
              rig={CAR_RIG}
              quality={quality}
              debug={debug}
              reducedMotion={reducedMotion}
              onReady={handleReady}
              onProgressFrame={debug ? handleProgressFrame : undefined}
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

      <header className="pointer-events-none absolute left-4 top-4 flex flex-col items-start gap-2 sm:left-6 sm:top-6">
        <h1
          className="rounded-lg px-3 py-1.5 text-lg font-bold tracking-wide backdrop-blur-md"
          style={{ background: finish.ui.panel }}
        >
          MechaShift
        </h1>
        {webglSupport !== false ? (
          <FinishSelect
            value={finish.id}
            onChange={changeFinish}
            disabled={finishLocked}
            foreground={finish.ui.foreground}
            panel={finish.ui.panel}
          />
        ) : null}
      </header>

      {webglSupport !== false ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => controller.toggle()}
            className="pointer-events-auto h-[52px] min-w-[200px] cursor-pointer rounded-full px-7 text-[19px] font-bold uppercase tracking-[0.06em] shadow-[0_8px_0_rgba(0,0,0,0.3),0_14px_30px_rgba(0,0,0,0.25)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-current active:translate-y-1"
            style={{ background: finish.ui.accent, color: finish.ui.accentForeground }}
          >
            {BUTTON_LABEL[state]}
          </button>
          <p
            role="status"
            aria-live="polite"
            className="rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] backdrop-blur-md"
            style={{ background: finish.ui.panel }}
          >
            {STATE_LABEL[state]}
          </p>
        </div>
      ) : null}

      {debug ? <DebugPanel sliderRef={sliderRef} outputRef={outputRef} gpuRef={gpuRef} onSeek={handleSeek} /> : null}
    </div>
  );
}

"use client";

import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { DEFAULT_FINISH_ID, getFinish } from "@/lib/finishes";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";
import { CAR_RIG } from "@/lib/rigs/car";
import { initialCamera } from "@/lib/scene/framing";
import { renderPixelRatio } from "@/lib/scene/quality";
import type { TransformState } from "@/lib/transform/state";
import type { WebGLStatus } from "@/lib/webgl";

import { useDebugFlag, useReducedMotion, useWebGLSupport } from "./client-flags";
import { DebugPanel } from "./DebugPanel";
import { TransformController } from "./transform-controller";
import { TransformScene } from "./TransformScene";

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

function handlesSpaceItself(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(SPACE_HANDLED_SELECTOR) !== null;
}

function formatProgress(progress: number): string {
  return progress.toFixed(3).replace(".", ",");
}

/**
 * Escenario principal: lienzo 3D a pantalla completa con el coche, control
 * provisional para transformar y, con `?debug=1`, el panel de diagnóstico.
 *
 * Expone en el contenedor `data-transform-state` (`vehicle | transforming |
 * robot | reverting`) y `data-webgl` (`pending | ready | unsupported`).
 */
export function TransformStage() {
  const webglSupport = useWebGLSupport();
  const debug = useDebugFlag();
  const reducedMotion = useReducedMotion();
  const finish = getFinish(DEFAULT_FINISH_ID);
  const colors = finish.defaultColors;

  const [controller] = useState(() => new TransformController());
  useEffect(() => {
    controller.setReducedMotion(reducedMotion);
  }, [controller, reducedMotion]);
  useEffect(() => () => controller.dispose(), [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, () => "vehicle" as const);

  // `data-webgl="ready"` cuando la GPU ha completado el primer fotograma (ver `gpu-ready.ts`).
  const [hasRendered, setHasRendered] = useState(false);
  const handleReady = useCallback(() => setHasRendered(true), []);

  const fadeRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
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

  // Barra espaciadora: transforma o vuelve, salvo si el foco está en un control que ya la usa.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== " ") return;
      if (event.altKey || event.ctrlKey || event.metaKey || handlesSpaceItself(event.target)) return;
      event.preventDefault();
      if (!event.repeat) controller.toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [controller]);

  const handleProgressFrame = useCallback((progress: number) => {
    if (progress === lastShownProgress.current) return;
    lastShownProgress.current = progress;
    if (sliderRef.current && document.activeElement !== sliderRef.current) {
      sliderRef.current.value = String(progress);
    }
    if (outputRef.current) outputRef.current.textContent = formatProgress(progress);
  }, []);

  const handleSeek = useCallback((progress: number) => controller.seek(progress), [controller]);

  const dpr = useMemo(
    () =>
      webglSupport === true
        ? renderPixelRatio({
            devicePixelRatio: window.devicePixelRatio,
            width: window.innerWidth,
            height: window.innerHeight,
            coarsePointer: window.matchMedia("(pointer: coarse)").matches,
          })
        : 1,
    [webglSupport],
  );

  let status: WebGLStatus = "pending";
  if (webglSupport === false) status = "unsupported";
  else if (webglSupport === true && hasRendered) status = "ready";

  const [camX, camY, camZ] = initialCamera().position;

  return (
    <div
      data-testid="scene"
      data-transform-state={state}
      data-webgl={status}
      className="fixed inset-0 h-dvh w-full select-none overflow-hidden"
      style={{ background: finish.background, color: finish.ui.foreground }}
    >
      <div ref={fadeRef} className="absolute inset-0">
        {webglSupport === true ? (
          <Canvas
            shadows="percentage"
            dpr={dpr}
            camera={{ fov: finish.camera.fov, near: CAMERA_NEAR, far: CAMERA_FAR, position: [camX, camY, camZ] }}
            gl={{
              antialias: true,
              alpha: finish.renderer.transparent,
              // Solo en diagnóstico: permite leer los píxeles del lienzo en cualquier momento
              // (pruebas E2E) sin el coste de conservar el búfer en producción.
              preserveDrawingBuffer: debug,
              powerPreference: "high-performance",
            }}
            onCreated={({ gl }) => {
              gl.toneMapping = finish.renderer.toneMapping;
              gl.toneMappingExposure = finish.renderer.exposure;
              if (finish.renderer.transparent) gl.setClearColor(0x000000, 0);
            }}
            role="img"
            aria-label="Escena 3D: un coche low-poly que se transforma en robot"
          >
            <TransformScene
              controller={controller}
              finish={finish}
              colors={colors}
              rig={CAR_RIG}
              debug={debug}
              reducedMotion={reducedMotion}
              onReady={handleReady}
              onProgressFrame={debug ? handleProgressFrame : undefined}
            />
          </Canvas>
        ) : null}
      </div>

      <div
        ref={flashRef}
        data-testid="flash"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: EPIC_RHYTHM.flash.background, opacity: 0 }}
      />

      {webglSupport === false ? (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <p role="alert" className="max-w-md rounded-xl bg-white/85 p-5 text-center text-base">
            Tu navegador no admite WebGL 2, necesario para mostrar la escena 3D. Prueba con un navegador
            actualizado o activa la aceleración gráfica.
          </p>
        </div>
      ) : null}

      <header className="pointer-events-none absolute left-4 top-4 sm:left-6 sm:top-6">
        <h1 className="rounded-lg bg-white/55 px-3 py-1.5 text-lg font-bold tracking-wide backdrop-blur-md">
          MechaShift
        </h1>
      </header>

      {webglSupport !== false ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => controller.toggle()}
            className="pointer-events-auto h-[52px] min-w-[200px] cursor-pointer rounded-full px-7 text-[17px] font-bold uppercase tracking-[0.06em] shadow-[0_8px_0_rgba(43,33,24,0.35),0_14px_30px_rgba(80,40,20,0.25)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-current active:translate-y-1"
            style={{ background: finish.ui.accent, color: finish.ui.accentForeground }}
          >
            {BUTTON_LABEL[state]}
          </button>
          <p
            role="status"
            aria-live="polite"
            className="rounded-full bg-white/60 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] backdrop-blur-md"
          >
            {STATE_LABEL[state]}
          </p>
        </div>
      ) : null}

      {debug ? <DebugPanel sliderRef={sliderRef} outputRef={outputRef} onSeek={handleSeek} /> : null}
    </div>
  );
}

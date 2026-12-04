"use client";

import { Canvas } from "@react-three/fiber";
import gsap from "gsap";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

import { piecePan } from "@/lib/audio/cues";
import { SoundDirector, type PlayedSoundEvent } from "@/lib/audio/director";
import { SoundEngine } from "@/lib/audio/engine";
import { paletteFor } from "@/lib/audio/timbre";
import { getFinish, nextFinishId, parseFinishId, type FinishId } from "@/lib/finishes";
import type { ColorZone, ZoneColors } from "@/lib/finishes/types";
import type { AuthMode, Credentials } from "@/lib/garage/auth";
import type { GarageUser } from "@/lib/garage/backend";
import type { GarageVehicle } from "@/lib/garage/schema";
import type { Combination } from "@/lib/garage/slots";
import { EPIC_RHYTHM } from "@/lib/rhythm/epic";
import { initialCamera, type SafeArea } from "@/lib/scene/framing";
import { qualityLevel, renderPixelRatio, type DisplayInfo, type QualityLevel } from "@/lib/scene/quality";
import { isMoving, type TransformState } from "@/lib/transform/state";
import { serializeZoneColors, withZoneColor } from "@/lib/ui/colors";
import { accentTextOnGlass, readableTextOn } from "@/lib/ui/contrast";
import { browserNoticeClock, expireAfterPaint, NOTICE_DURATION_MS } from "@/lib/ui/notice";
import { blockingSelectorFor, shortcutFor, SHORTCUT_KEYS } from "@/lib/ui/shortcuts";
import {
  isVehicleAvailable,
  parseVehicleId,
  rigFor,
  vehicleAt,
  VEHICLE_NAMES,
  VEHICLE_PHRASES,
  type VehicleId,
} from "@/lib/vehicles";
import type { WebGLStatus } from "@/lib/webgl";

import { AuthDialog } from "../garage/AuthDialog";
import { ConfirmDeleteDialog } from "../garage/ConfirmDeleteDialog";
import { HangarView } from "../garage/HangarView";
import { SaveDialog } from "../garage/SaveDialog";
import { useGarage } from "../garage/use-garage";
import { ColorControls } from "../ui/ColorControls";
import { HeaderNav, type AppView } from "../ui/HeaderNav";
import { ControlSheet, SheetChips, type SheetSection } from "../ui/MobileControls";
import { SoundToggle } from "../ui/SoundToggle";
import { Telemetry } from "../ui/Telemetry";
import { VehicleSelector } from "../ui/VehicleSelector";
import {
  useCompactLayout,
  useDebugFlag,
  useFinishParam,
  useLensDisabledParam,
  useQualityParam,
  useReducedMotion,
  useVehicleParam,
  useWebGLSupport,
} from "./client-flags";
import { DebugPanel } from "./DebugPanel";
import { FinishBackOverlay, FinishFrontOverlay } from "./FinishOverlays";
import { FinishSelect } from "./FinishSelect";
import { TransformController } from "./transform-controller";
import type { ScreenBounds, ScreenPoint } from "./scene-director";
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

/**
 * Diagnóstico (`?debug=1`): nombre del evento de `window` con cada suceso de
 * sonido que suena (para comprobar en el navegador que no se adelanta).
 */
export const SOUND_DEBUG_EVENT = "mechashift:sound";

function publishSoundEvent({ event, progress, when, contextTime }: PlayedSoundEvent): void {
  window.dispatchEvent(
    new CustomEvent(SOUND_DEBUG_EVENT, {
      detail: {
        id: event.id,
        kind: event.kind,
        threshold: event.threshold,
        direction: event.direction,
        progress,
        when,
        contextTime,
      },
    }),
  );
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
 * Encuadre en pantallas compactas: separación (px CSS) entre el rig y la
 * telemetría o la barra inferior, y margen lateral (px CSS).
 */
const SAFE_AREA_GAP_PX = 8;
const SAFE_AREA_SIDE_PX = 10;

/**
 * Zona del escenario que dejan libre la cabecera, la telemetría y la barra
 * inferior, en fracciones de su tamaño (ver `SafeArea`). `null` si falta la
 * barra o el escenario no tiene tamaño.
 */
function measureSafeArea(stage: HTMLElement): SafeArea | null {
  const rect = stage.getBoundingClientRect();
  const bar = stage.querySelector(".hud-bottom");
  if (!bar || rect.height <= 0 || rect.width <= 0) return null;
  const tops = [".hud-tele", ".hud-logo"]
    .map((selector) => stage.querySelector(selector)?.getBoundingClientRect().bottom)
    .filter((value): value is number => value !== undefined);
  const top = Math.max(rect.top, ...tops) + SAFE_AREA_GAP_PX;
  const bottom = bar.getBoundingClientRect().top - SAFE_AREA_GAP_PX;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return {
    top: round((top - rect.top) / rect.height),
    bottom: round((bottom - rect.top) / rect.height),
    side: round(SAFE_AREA_SIDE_PX / rect.width),
  };
}

function sameSafeArea(a: SafeArea | null, b: SafeArea | null): boolean {
  return a === b || (a !== null && b !== null && a.top === b.top && a.bottom === b.bottom && a.side === b.side);
}

/** Diálogo abierto sobre la pantalla (como mucho uno). */
type OpenDialog =
  | { readonly kind: "auth"; readonly reason: "menu" | "save" }
  | { readonly kind: "save" }
  | { readonly kind: "delete"; readonly entry: GarageVehicle }
  | null;

/** `true` si hay una ventana modal abierta (los atajos no actúan detrás de ella). */
function modalOpen(): boolean {
  return document.querySelector("dialog[open]") !== null;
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
 * - `data-view` (`workshop | hangar`), `data-garage` (estado de la sesión del
 *   hangar: `unavailable | loading | signed-out | signed-in`) y
 *   `data-garage-active` (id del vehículo del hangar cargado, o vacío),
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
  const vehicleParam = useVehicleParam();
  const qualityParam = useQualityParam();
  const lensDisabled = useLensDisabledParam();
  const compact = useCompactLayout();

  // El acabado inicial sale de `?finish=` (un id desconocido cae en el de por defecto);
  // después manda la elección del usuario.
  const [chosenFinishId, setChosenFinishId] = useState<FinishId | null>(null);
  const finishId = chosenFinishId ?? parseFinishId(finishParam);
  const finish = getFinish(finishId);

  const [customColors, setCustomColors] = useState<CustomColors | null>(null);
  const colors = customColors?.finishId === finishId ? customColors.colors : finish.defaultColors;

  // El vehículo inicial sale de `?vehicle=` (uno desconocido o sin rig cae en el de por defecto);
  // después manda la elección del usuario.
  const [chosenVehicleId, setVehicleId] = useState<VehicleId | null>(null);
  const vehicleId = chosenVehicleId ?? parseVehicleId(vehicleParam);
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
  const [soundDirector] = useState(() => new SoundDirector(sound));
  // Con `?debug=1`, cada suceso de sonido se publica como `SOUND_DEBUG_EVENT` en `window`.
  useEffect(() => soundDirector.setListener(debug ? publishSoundEvent : null), [soundDirector, debug]);
  useEffect(() => sound.setPalette(paletteFor(finishId)), [sound, finishId]);

  const [transformCount, setTransformCount] = useState(0);

  const { store: garage, state: garageState } = useGarage();
  const [view, setView] = useState<AppView>("workshop");
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [notice, setNotice] = useState({ id: 0, text: "" });
  const goRef = useRef<HTMLButtonElement>(null);
  const hangarHeadingRef = useRef<HTMLHeadingElement>(null);

  // Hoja de acabado y colores de la barra compacta (móvil). Solo existe en el taller, con la
  // barra compacta y sin ventanas abiertas.
  const sheetId = useId();
  const [sheet, setSheet] = useState<SheetSection | null>(null);
  if (sheet !== null && (compact !== true || view !== "workshop" || dialog !== null)) setSheet(null);
  const sheetRef = useRef<HTMLElement>(null);
  const finishChipRef = useRef<HTMLButtonElement>(null);
  const colorsChipRef = useRef<HTMLButtonElement>(null);
  /** Acceso que abrió la hoja por última vez: adonde vuelve el foco al cerrarla. */
  const sheetOrigin = useRef<SheetSection>("finish");
  const closeSheet = useCallback((restoreFocus: boolean) => {
    setSheet(null);
    if (restoreFocus) (sheetOrigin.current === "finish" ? finishChipRef : colorsChipRef).current?.focus();
  }, []);
  const toggleSheet = useCallback(
    (section: SheetSection) => {
      if (sheet === section) {
        closeSheet(true);
        return;
      }
      sheetOrigin.current = section;
      setSheet(section);
    },
    [sheet, closeSheet],
  );
  // Al transformar (botón o barra espaciadora) la hoja se cierra; si el foco estaba dentro,
  // vuelve al acceso que la abrió.
  useEffect(
    () =>
      controller.on({
        start() {
          closeSheet(sheetRef.current?.contains(document.activeElement) ?? false);
        },
      }),
    [controller, closeSheet],
  );

  // Zona visible del lienzo con la barra compacta: el rig se encaja en ella. Se mide de nuevo
  // cuando cambia el tamaño del escenario, de la barra o de la telemetría (giro del teléfono,
  // barra del navegador, área segura).
  const stageRef = useRef<HTMLDivElement>(null);
  const [safeArea, setSafeArea] = useState<SafeArea | null>(null);
  const workshopVisible = view === "workshop";
  useEffect(() => {
    const stage = stageRef.current;
    if (!compact || !workshopVisible || !stage) return;
    const update = () => {
      const next = measureSafeArea(stage);
      if (next) setSafeArea((current) => (sameSafeArea(current, next) ? current : next));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    for (const selector of [".hud-bottom", ".hud-tele"]) {
      const element = stage.querySelector(selector);
      if (element) observer.observe(element);
    }
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [compact, workshopVisible]);

  // Combinación del taller, para el contador del vehículo activo al completar una transformación.
  const combinationRef = useRef<Combination>({ vehicle: vehicleId, finish: finishId, colors });
  useEffect(() => {
    combinationRef.current = { vehicle: vehicleId, finish: finishId, colors };
  });

  const announce = useCallback((text: string) => setNotice((current) => ({ id: current.id + 1, text })), []);
  // El aviso cuenta su tiempo desde que se pinta, no desde que se pide (ver `expireAfterPaint`).
  useEffect(() => {
    if (!notice.text) return;
    return expireAfterPaint(browserNoticeClock, NOTICE_DURATION_MS, () =>
      setNotice((current) => ({ ...current, text: "" })),
    );
  }, [notice]);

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
      sound.setPalette(paletteFor(id));
      sound.playFinishChange();
    },
    [controller, finishId, sound],
  );

  // Como el acabado: solo en reposo (vehículo o robot). El rig anterior se libera al cambiar
  // (`TransformScene` crea los recursos del rig nuevo y libera los del anterior).
  const changeVehicle = useCallback(
    (id: VehicleId) => {
      if (id === vehicleId || !isVehicleAvailable(id) || isMoving(controller.getState())) return;
      setVehicleId(id);
    },
    [controller, vehicleId],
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
  // Destello al encajar: el del acabado (el neón lo suaviza) o el del ritmo épico.
  const flashSpec = finish.effects.flash ?? EPIC_RHYTHM.flash;
  const progressBarRef = useRef<HTMLSpanElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
  const gpuRef = useRef<HTMLParagraphElement>(null);
  const boundsRef = useRef<HTMLParagraphElement>(null);
  const [showAxes, setShowAxes] = useState(true);
  const lastShownProgress = useRef(-1);

  // Fundido de movimiento reducido, destello al encajar, contador y sonido.
  useEffect(
    () =>
      controller.on({
        // El sonido sigue al progreso dibujado (`handleProgressFrame`): aquí solo se prepara la partitura.
        start(target) {
          soundDirector.begin({
            direction: target === 1 ? 1 : -1,
            from: controller.progress,
            windows: rig.parts.map((part) => part.window),
            pans: rig.parts.map((part) => piecePan(part.vehicle.position[0], part.robot.position[0])),
            reducedMotion: controller.reducedMotion,
          });
        },
        seek() {
          soundDirector.stop();
        },
        fade(opacity) {
          if (fadeRef.current) fadeRef.current.style.opacity = String(opacity);
        },
        complete(target) {
          if (target === 1) {
            setTransformCount((count) => count + 1);
            void garage.recordTransform(combinationRef.current);
          }
          const flash = flashRef.current;
          if (target !== 1 || controller.reducedMotion || !flash) return;
          gsap.fromTo(
            flash,
            { opacity: flashSpec.peakOpacity },
            { opacity: 0, duration: EPIC_RHYTHM.flash.duration, ease: EPIC_RHYTHM.flash.ease },
          );
        },
      }),
    [controller, soundDirector, rig, garage, flashSpec],
  );

  // Vista del hangar: el foco va al título al entrar y al botón Transformar al volver al taller.
  const previousView = useRef<AppView>(view);
  useEffect(() => {
    if (previousView.current === view) return;
    previousView.current = view;
    if (view === "hangar") hangarHeadingRef.current?.focus();
    else if (!modalOpen()) goRef.current?.focus();
  }, [view]);

  const toggleHangar = useCallback(() => setView((current) => (current === "hangar" ? "workshop" : "hangar")), []);

  const openSave = useCallback(() => {
    if (garageState.status === "signed-in") setDialog({ kind: "save" });
    else setDialog({ kind: "auth", reason: "save" });
  }, [garageState.status]);

  const authenticate = useCallback(
    (mode: AuthMode, credentials: Credentials) => garage.authenticate(mode, credentials),
    [garage],
  );

  const onAuthenticated = useCallback(
    (user: GarageUser, mode: AuthMode) => {
      setDialog((current) => (current?.kind === "auth" && current.reason === "save" ? { kind: "save" } : null));
      announce(mode === "sign-up" ? `Cuenta creada. Has entrado como ${user.email}.` : `Has entrado como ${user.email}.`);
    },
    [announce],
  );

  const signOut = useCallback(async () => {
    await garage.signOut();
    announce("Has salido de tu cuenta.");
  }, [garage, announce]);

  const saveCurrent = useCallback(
    (name: string) => garage.save({ name, vehicle: vehicleId, finish: finishId, colors }),
    [garage, vehicleId, finishId, colors],
  );

  const loadEntry = useCallback(
    (entry: GarageVehicle) => {
      if (isMoving(controller.getState())) return;
      if (!isVehicleAvailable(entry.vehicle)) {
        announce(`${VEHICLE_NAMES[entry.vehicle]}: todavía no está disponible en el taller.`);
        return;
      }
      // Primero el acabado y después sus colores: los guardados prevalecen sobre los del acabado.
      setVehicleId(entry.vehicle);
      setChosenFinishId(entry.finish);
      setCustomColors({ finishId: entry.finish, colors: entry.colors });
      garage.setActive(entry.id);
      setView("workshop");
      announce(`«${entry.name}» cargado en el taller.`);
    },
    [controller, garage, announce],
  );

  const confirmDelete = useCallback(
    async (entry: GarageVehicle): Promise<string | null> => {
      const result = await garage.remove(entry.id);
      if (!result.ok) return result.message;
      setDialog(null);
      announce(`«${entry.name}» borrado del hangar.`);
      return null;
    },
    [garage, announce],
  );

  // Atajos: 1–4 (vehículo), A (siguiente acabado), M (sonido), G (hangar) y barra espaciadora.
  // Detrás de una ventana modal no actúa ninguno; en el hangar, solo G.
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    const action = shortcutFor(event);
    if (!action || modalOpen() || closestMatch(event.target, blockingSelectorFor(action))) return;
    if (view === "hangar" && action.kind !== "toggle-hangar") return;
    event.preventDefault();
    if (event.repeat) return;
    switch (action.kind) {
      case "toggle-hangar":
        toggleHangar();
        return;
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
      // Los sonidos cuyo umbral cruza este fotograma suenan ahora, con la imagen ya dibujada.
      soundDirector.frame(progress);
      if (!debug) return;
      if (sliderRef.current && document.activeElement !== sliderRef.current) {
        sliderRef.current.value = String(progress);
      }
      if (outputRef.current) outputRef.current.textContent = formatProgress(progress);
    },
    [debug, soundDirector],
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
    element.dataset.vehicle = info.vehicle;
    // Número de muestra: las pruebas comparan muestras distintas, no la misma leída dos veces.
    element.dataset.sample = String(Number(element.dataset.sample ?? "0") + 1);
  }, []);

  const handleRigBounds = useCallback((bounds: ScreenBounds, progress: number, platform: ScreenPoint) => {
    const element = boundsRef.current;
    if (!element) return;
    const f = (v: number) => v.toFixed(3);
    element.textContent = `Encuadre del rig: arriba ${f(bounds.top)} · abajo ${f(bounds.bottom)} · izquierda ${f(bounds.left)} · derecha ${f(bounds.right)}`;
    // El centro de la plataforma, solo en atributos: el panel no crece (en horizontal taparía la barra).
    element.dataset.top = f(bounds.top);
    element.dataset.bottom = f(bounds.bottom);
    element.dataset.left = f(bounds.left);
    element.dataset.right = f(bounds.right);
    element.dataset.platformX = f(platform.x);
    element.dataset.platformY = f(platform.y);
    // Progreso del fotograma medido y número de muestra: las pruebas esperan dos muestras
    // distintas tomadas con la transformación terminada, no la misma leída dos veces ni una
    // tomada a mitad de la cámara épica.
    element.dataset.progress = f(progress);
    element.dataset.sample = String(Number(element.dataset.sample ?? "0") + 1);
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
      data-view={view}
      data-dialog={dialog?.kind}
      data-garage={garageState.status}
      data-garage-active={garageState.activeId ?? ""}
      data-layout={compact === null ? undefined : compact ? "compact" : "full"}
      ref={stageRef}
      className="hud-stage fixed inset-0 h-dvh w-full select-none overflow-hidden"
      style={accentStyle}
    >
      <FinishBackOverlay overlays={finish.overlays} state={state} reducedMotion={reducedMotion} />
      <div ref={fadeRef} className="hud-canvas absolute inset-0">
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
            aria-label={`Escena 3D: ${VEHICLE_PHRASES[vehicleId]} low-poly que se transforma en robot`}
          >
            <TransformScene
              controller={controller}
              finish={finish}
              colors={colors}
              rig={rig}
              quality={quality}
              debug={debug}
              showAxes={showAxes}
              reducedMotion={reducedMotion}
              safeArea={compact && !(debug && lensDisabled) ? safeArea : null}
              onReady={handleReady}
              onProgressFrame={handleProgressFrame}
              onGpuInfo={debug ? handleGpuInfo : undefined}
              onRigBounds={debug ? handleRigBounds : undefined}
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
        style={{ background: flashSpec.background, opacity: 0 }}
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
        {controlsVisible ? (
          <HeaderNav
            view={view}
            signedIn={garageState.status === "signed-in"}
            authOpen={dialog?.kind === "auth"}
            email={garageState.user?.email ?? null}
            onView={setView}
            onSignIn={() => setDialog({ kind: "auth", reason: "menu" })}
            onSignOut={() => void signOut()}
          />
        ) : null}
      </header>

      {controlsVisible && view === "hangar" ? (
        <HangarView
          state={garageState}
          headingRef={hangarHeadingRef}
          loadDisabled={locked}
          onLoad={loadEntry}
          onDelete={(entry) => setDialog({ kind: "delete", entry })}
          onSignIn={() => setDialog({ kind: "auth", reason: "menu" })}
          onRetry={() => void garage.reload()}
        />
      ) : null}

      {controlsVisible && view === "workshop" ? (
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
          {/* Hasta saber si la pantalla es compacta (en el servidor no se sabe) no se dibuja la
              barra: así no aparece un instante la que no toca. */}
          {compact === null ? null : (
            <div className="hud-bottom" data-testid="bottom-bar">
              <VehicleSelector
                value={vehicleId}
                isAvailable={isVehicleAvailable}
                onChange={changeVehicle}
                disabled={locked}
              />
              {/* Escritorio: el dock de la maqueta. Móvil: barra compacta con el acabado activo,
                  los colores, Transformar y Guardar; acabados, colores y paletas, en la hoja. */}
              <div className={compact ? "hud-dock hud-dock-compact" : "hud-dock"}>
                {compact ? (
                  <SheetChips
                    finishId={finish.id}
                    colors={colors}
                    open={sheet}
                    sheetId={sheetId}
                    finishRef={finishChipRef}
                    colorsRef={colorsChipRef}
                    onToggle={toggleSheet}
                  />
                ) : (
                  <>
                    <FinishSelect value={finish.id} onChange={changeFinish} disabled={locked} />
                    <span className="hud-sep" aria-hidden="true" />
                    <ColorControls colors={colors} onZoneChange={changeZone} onPalette={applyPalette} />
                  </>
                )}
                <button
                  ref={goRef}
                  type="button"
                  className="hud-go"
                  aria-keyshortcuts={SHORTCUT_KEYS.transform}
                  onClick={() => controller.toggle()}
                >
                  {BUTTON_LABEL[state]}
                </button>
                <button type="button" className="hud-save" aria-label="Guardar en el hangar" onClick={openSave}>
                  <span aria-hidden="true">＋</span>
                  <small aria-hidden="true">Guardar</small>
                </button>
              </div>
              {compact && sheet !== null ? (
                <ControlSheet
                  id={sheetId}
                  section={sheet}
                  sheetRef={sheetRef}
                  finishId={finish.id}
                  onFinish={changeFinish}
                  locked={locked}
                  colors={colors}
                  onZoneChange={changeZone}
                  onPalette={applyPalette}
                  onClose={closeSheet}
                />
              ) : null}
            </div>
          )}
          <p className="hud-hint">Arrastra para girar · rueda para acercar</p>
        </>
      ) : null}

      <div
        className={`hud-toast${notice.text ? " is-visible" : ""}`}
        aria-live="polite"
        aria-atomic="true"
        data-testid="notice"
      >
        {notice.text}
      </div>

      {dialog?.kind === "auth" ? (
        <AuthDialog
          available={garageState.status !== "unavailable"}
          reason={dialog.reason}
          onAuthenticate={authenticate}
          onSuccess={onAuthenticated}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "save" ? (
        <SaveDialog
          summary={`${VEHICLE_NAMES[vehicleId]} · ${finish.shortName}`}
          colors={colors}
          onSave={saveCurrent}
          onSaved={(name) => {
            setDialog(null);
            announce(`«${name}» guardado en el hangar.`);
          }}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "delete" ? (
        <ConfirmDeleteDialog
          name={dialog.entry.name}
          onConfirm={() => confirmDelete(dialog.entry)}
          onClose={() => setDialog(null)}
          returnFocus={() =>
            document.querySelector<HTMLElement>(`[data-delete-id="${dialog.entry.id}"]`) ?? hangarHeadingRef.current
          }
        />
      ) : null}

      {debug ? (
        <DebugPanel
          sliderRef={sliderRef}
          outputRef={outputRef}
          gpuRef={gpuRef}
          boundsRef={boundsRef}
          onSeek={handleSeek}
          showAxes={showAxes}
          onShowAxes={setShowAxes}
        />
      ) : null}
    </div>
  );
}

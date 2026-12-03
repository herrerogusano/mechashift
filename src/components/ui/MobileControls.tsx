"use client";

import { useEffect, useId, useRef, type CSSProperties, type RefObject } from "react";

import { getFinish, type FinishId } from "@/lib/finishes";
import type { ColorZone, ZoneColors } from "@/lib/finishes/types";
import { COLOR_ZONES } from "@/lib/ui/colors";

import { FinishSelect } from "../scene/FinishSelect";
import { PaletteGrid, ZoneFields } from "./ColorControls";

/** Sección de la hoja que recibe el foco al abrirla. */
export type SheetSection = "finish" | "colors";

/** Controles que, al tocarlos fuera de la hoja, la cierran sin robar el foco. */
const FOCUSABLE_SELECTOR = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

interface SheetChipsProps {
  readonly finishId: FinishId;
  readonly colors: ZoneColors;
  /** Sección abierta, o `null` con la hoja cerrada. */
  readonly open: SheetSection | null;
  readonly sheetId: string;
  readonly finishRef: RefObject<HTMLButtonElement | null>;
  readonly colorsRef: RefObject<HTMLButtonElement | null>;
  readonly onToggle: (section: SheetSection) => void;
}

/**
 * Accesos de la barra compacta de móvil: el acabado activo y los colores.
 * Cada uno abre (o cierra) la hoja de acabado y colores por su sección.
 */
export function SheetChips({ finishId, colors, open, sheetId, finishRef, colorsRef, onToggle }: SheetChipsProps) {
  const finish = getFinish(finishId);
  const swatch = { "--a": finish.ui.accent, "--b": finish.ui.swatch } as CSSProperties;
  return (
    <>
      <button
        ref={finishRef}
        type="button"
        className="hud-sheet-chip"
        aria-label={`Acabado: ${finish.name}`}
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-controls={open !== null ? sheetId : undefined}
        data-sheet-trigger="finish"
        onClick={() => onToggle("finish")}
      >
        <i className="hud-sheet-chip-finish" style={swatch} aria-hidden="true" />
        <span aria-hidden="true">{finish.shortName}</span>
      </button>
      <button
        ref={colorsRef}
        type="button"
        className="hud-sheet-chip"
        aria-label="Colores"
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-controls={open !== null ? sheetId : undefined}
        data-sheet-trigger="colors"
        onClick={() => onToggle("colors")}
      >
        <i className="hud-sheet-chip-colors" aria-hidden="true">
          {COLOR_ZONES.map((zone) => (
            <b key={zone} style={{ "--c": colors[zone] } as CSSProperties} />
          ))}
        </i>
        <span aria-hidden="true">Colores</span>
      </button>
    </>
  );
}

interface ControlSheetProps {
  readonly id: string;
  /** Sección que recibe el foco; al cambiarla con la hoja abierta, el foco pasa a ella. */
  readonly section: SheetSection;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly finishId: FinishId;
  readonly onFinish: (id: FinishId) => void;
  /** El acabado no cambia con las piezas en movimiento. */
  readonly locked: boolean;
  readonly colors: ZoneColors;
  readonly onZoneChange: (zone: ColorZone, value: string) => void;
  readonly onPalette: (colors: ZoneColors) => void;
  /**
   * Cierra la hoja. Con `restoreFocus`, el foco vuelve al acceso que la abrió
   * (Escape, botón de cerrar o toque fuera en una zona sin controles).
   */
  readonly onClose: (restoreFocus: boolean) => void;
}

/**
 * Hoja inferior de móvil con el acabado, los colores por zona y las paletas
 * rápidas. No es modal: el vehículo, el selector de vehículo y la barra siguen
 * a la vista y manejables. Se cierra al tocar fuera, con Escape, con su botón
 * o al transformar (`TransformStage`).
 */
export function ControlSheet({
  id,
  section,
  sheetRef,
  finishId,
  onFinish,
  locked,
  colors,
  onZoneChange,
  onPalette,
  onClose,
}: ControlSheetProps) {
  const titleId = useId();
  const pickers = useRef(new Map<ColorZone, HTMLInputElement>());

  // Al abrir (o al cambiar de sección), el foco va a la opción marcada del acabado o al
  // selector de la carrocería (no al campo de texto, para no sacar el teclado).
  useEffect(() => {
    const root = sheetRef.current;
    if (!root) return;
    if (section === "finish") root.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    else pickers.current.get("body")?.focus();
  }, [section, sheetRef]);

  // Un toque fuera de la hoja y de sus accesos la cierra. En fase de captura, porque los
  // controles de la cámara detienen el evento en el lienzo. Fuera de cualquier control (el
  // lienzo), se evita que el toque deje el foco en el documento: vuelve al acceso de origen.
  // Transformar cierra la hoja por su cuenta (`TransformStage`).
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (sheetRef.current?.contains(target) || target.closest("[data-sheet-trigger], .hud-go")) return;
      const onControl = target.closest(FOCUSABLE_SELECTOR) !== null;
      if (!onControl) event.preventDefault();
      onClose(!onControl);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose(true);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, sheetRef]);

  return (
    <section
      ref={sheetRef}
      id={id}
      className="hud-glass hud-sheet"
      role="dialog"
      aria-labelledby={titleId}
      data-testid="control-sheet"
    >
      <div className="hud-sheet-head">
        <h2 id={titleId}>Acabado y colores</h2>
        <button type="button" className="hud-editor-close" aria-label="Cerrar acabado y colores" onClick={() => onClose(true)}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="hud-sheet-body">
        <div className="hud-sheet-finish">
          <FinishSelect value={finishId} onChange={onFinish} disabled={locked} showActiveName />
        </div>
        <div className="hud-sheet-colors">
          <h3 className="hud-dock-title">Colores</h3>
          <ZoneFields
            colors={colors}
            onZoneChange={onZoneChange}
            registerPicker={(zone, element) => {
              if (element) pickers.current.set(zone, element);
              else pickers.current.delete(zone);
            }}
          />
          <h3 className="hud-dock-title hud-sheet-sub">Paletas rápidas</h3>
          <PaletteGrid onPalette={onPalette} />
        </div>
      </div>
    </section>
  );
}

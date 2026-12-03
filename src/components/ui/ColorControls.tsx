"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

import type { ColorZone, ZoneColors } from "@/lib/finishes/types";
import { COLOR_ZONES, HEX_ERROR_MESSAGE, parseHexColor, ZONE_LABELS } from "@/lib/ui/colors";
import { PALETTES, paletteLabel } from "@/lib/ui/palettes";

interface ColorControlsProps {
  readonly colors: ZoneColors;
  readonly onZoneChange: (zone: ColorZone, value: string) => void;
  readonly onPalette: (colors: ZoneColors) => void;
}

/**
 * Colores del dock (maqueta 05): una muestra por zona que abre el editor de
 * colores, con selector libre y campo hexadecimal por zona y las ocho paletas
 * rápidas (maqueta 02) en el lenguaje visual de la 05.
 */
export function ColorControls({ colors, onZoneChange, onPalette }: ColorControlsProps) {
  const editorId = useId();
  const [open, setOpen] = useState(false);
  const [focusZone, setFocusZone] = useState<ColorZone | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef(new Map<ColorZone, HTMLButtonElement>());
  const lastTrigger = useRef<ColorZone>("body");

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRefs.current.get(lastTrigger.current)?.focus();
  };

  // Un toque o clic fuera del dock cierra el editor (no es modal). Dentro del dock sigue
  // abierto: se puede transformar o cambiar de acabado mientras se editan los colores.
  // En fase de captura, porque los controles de la cámara detienen el evento en el lienzo.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      const area = root?.closest(".hud-dock") ?? root;
      if (area && event.target instanceof Node && !area.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const onEditorKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      close(true);
    }
  };

  return (
    <div className="hud-dock-group hud-colors" ref={rootRef}>
      <h2 className="hud-dock-title">Colores</h2>
      <div className="hud-zonas">
        {COLOR_ZONES.map((zone) => (
          <button
            key={zone}
            ref={(element) => {
              if (element) triggerRefs.current.set(zone, element);
              else triggerRefs.current.delete(zone);
            }}
            type="button"
            className="hud-zona"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={editorId}
            data-zone={zone}
            onClick={() => {
              lastTrigger.current = zone;
              if (open && focusZone === zone) {
                setOpen(false);
                return;
              }
              setFocusZone(zone);
              setOpen(true);
            }}
          >
            <i style={{ "--c": colors[zone] } as CSSProperties} aria-hidden="true" />
            <span>{ZONE_LABELS[zone]}</span>
            <code className="hud-sr-only">{colors[zone]}</code>
          </button>
        ))}
      </div>
      {open ? (
        <ColorEditor
          id={editorId}
          colors={colors}
          focusZone={focusZone}
          onZoneChange={onZoneChange}
          onPalette={onPalette}
          onClose={() => close(true)}
          onKeyDown={onEditorKeyDown}
        />
      ) : null}
    </div>
  );
}

interface ColorEditorProps {
  readonly id: string;
  readonly colors: ZoneColors;
  readonly focusZone: ColorZone | null;
  readonly onZoneChange: (zone: ColorZone, value: string) => void;
  readonly onPalette: (colors: ZoneColors) => void;
  readonly onClose: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

function ColorEditor({ id, colors, focusZone, onZoneChange, onPalette, onClose, onKeyDown }: ColorEditorProps) {
  const titleId = useId();
  const pickerRefs = useRef(new Map<ColorZone, HTMLInputElement>());

  // Al abrir, el foco va al selector de la zona pulsada (no al campo de texto, para no
  // sacar el teclado en pantallas táctiles).
  useEffect(() => {
    if (focusZone) pickerRefs.current.get(focusZone)?.focus();
  }, [focusZone]);

  return (
    <section id={id} className="hud-glass hud-editor" role="dialog" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <div className="hud-editor-head">
        <h3 id={titleId}>Editar colores</h3>
        <button type="button" className="hud-editor-close" aria-label="Cerrar colores" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <ZoneFields
        colors={colors}
        onZoneChange={onZoneChange}
        registerPicker={(zone, element) => {
          if (element) pickerRefs.current.set(zone, element);
          else pickerRefs.current.delete(zone);
        }}
      />
      <h3 className="hud-editor-sub">Paletas rápidas</h3>
      <PaletteGrid onPalette={onPalette} />
    </section>
  );
}

interface ZoneFieldsProps {
  readonly colors: ZoneColors;
  readonly onZoneChange: (zone: ColorZone, value: string) => void;
  /** Recibe el selector de color de cada zona (para enfocarlo al abrir). */
  readonly registerPicker: (zone: ColorZone, element: HTMLInputElement | null) => void;
}

/** Las cuatro zonas de color, cada una con selector libre y campo hexadecimal. */
export function ZoneFields({ colors, onZoneChange, registerPicker }: ZoneFieldsProps) {
  return (
    <div className="hud-editor-zones">
      {COLOR_ZONES.map((zone) => (
        <ZoneField
          key={zone}
          zone={zone}
          value={colors[zone]}
          onChange={(value) => onZoneChange(zone, value)}
          pickerRef={(element) => registerPicker(zone, element)}
        />
      ))}
    </div>
  );
}

/** Las ocho paletas rápidas. */
export function PaletteGrid({ onPalette }: { readonly onPalette: (colors: ZoneColors) => void }) {
  return (
    <div className="hud-pals" role="group" aria-label="Paletas rápidas">
      {PALETTES.map((palette) => (
        <button
          key={palette.id}
          type="button"
          className="hud-pal"
          title={palette.name}
          aria-label={paletteLabel(palette)}
          data-palette={palette.id}
          onClick={() => onPalette(palette.colors)}
          style={
            {
              "--c1": palette.colors.body,
              "--c2": palette.colors.details,
              "--c3": palette.colors.accent,
              "--c4": palette.colors.lights,
            } as CSSProperties
          }
        >
          <i aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

interface ZoneFieldProps {
  readonly zone: ColorZone;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly pickerRef: (element: HTMLInputElement | null) => void;
}

/**
 * Una zona: selector libre (`<input type="color">`) y campo hexadecimal. Un
 * hexadecimal válido se aplica al escribirlo; uno inválido no se aplica y,
 * al confirmar (Intro) o salir del campo, muestra un error accesible.
 */
function ZoneField({ zone, value, onChange, pickerRef }: ZoneFieldProps) {
  const hexId = useId();
  const errorId = useId();
  const label = ZONE_LABELS[zone];
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  // El valor aplicado puede cambiar desde fuera (paleta, selector): el campo lo sigue.
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setDraft(value);
    setInvalid(false);
  }

  const commit = () => {
    const parsed = parseHexColor(draft);
    if (parsed) {
      setDraft(parsed);
      setInvalid(false);
      if (parsed !== value) onChange(parsed);
    } else {
      setInvalid(true);
    }
  };

  return (
    <div className="hud-zone-row" data-zone-row={zone}>
      <input
        ref={pickerRef}
        type="color"
        className="hud-zone-picker"
        aria-label={`Color de ${label}`}
        value={value.toLowerCase()}
        onChange={(event) => {
          const parsed = parseHexColor(event.currentTarget.value);
          if (parsed) onChange(parsed);
        }}
      />
      <label htmlFor={hexId} className="hud-zone-label">
        {label}
      </label>
      <input
        id={hexId}
        type="text"
        className="hud-zone-hex"
        aria-label={`Hexadecimal de ${label}`}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={9}
        value={draft}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setDraft(next);
          const parsed = parseHexColor(next);
          if (parsed) {
            setInvalid(false);
            if (parsed !== value) onChange(parsed);
          }
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
      {invalid ? (
        <p id={errorId} className="hud-zone-error" role="alert">
          {HEX_ERROR_MESSAGE}
        </p>
      ) : null}
    </div>
  );
}

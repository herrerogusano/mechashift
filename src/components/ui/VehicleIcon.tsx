import type { ZoneColors } from "@/lib/finishes/types";
import type { VehicleId } from "@/lib/vehicles";

/** Siluetas de la maqueta 05 (48 × 24), en el color del texto. */
export function VehicleIcon({ id }: { readonly id: VehicleId }) {
  const common = { fill: "none", stroke: "currentColor", strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 48 24" aria-hidden="true" focusable="false">
      {id === "car" ? (
        <>
          <path d="M4 17h40v-4l-6-2-6-6H16l-6 6-6 2z" strokeWidth="2.2" {...common} />
          <circle cx="13" cy="18" r="3.5" fill="currentColor" />
          <circle cx="35" cy="18" r="3.5" fill="currentColor" />
        </>
      ) : null}
      {id === "bike" ? (
        <>
          <circle cx="10" cy="16" r="6" strokeWidth="2.2" {...common} />
          <circle cx="38" cy="16" r="6" strokeWidth="2.2" {...common} />
          <path d="M10 16l8-9h9l5 4h6l-6 5M18 7l6 9h8" strokeWidth="2.2" {...common} />
        </>
      ) : null}
      {id === "truck" ? (
        <>
          <path d="M3 17V5h26v12zM29 9h9l6 5v3H29" strokeWidth="2.2" {...common} />
          <circle cx="11" cy="18" r="3.2" fill="currentColor" />
          <circle cx="21" cy="18" r="3.2" fill="currentColor" />
          <circle cx="37" cy="18" r="3.2" fill="currentColor" />
        </>
      ) : null}
      {id === "jet" ? (
        <path d="M3 12l10-2 6-7h4l-3 7 12-1 6-5h4l-3 8 3 8h-4l-6-5-12-1 3 7h-4l-6-7z" strokeWidth="2" {...common} />
      ) : null}
    </svg>
  );
}

/**
 * Miniatura del hangar: la silueta del vehículo pintada con sus cuatro
 * colores (carrocería de relleno, detalles en ruedas y perfil, acento en la
 * línea de carácter y luces en el faro). Es un dibujo vectorial: no hace falta
 * capturar el lienzo ni guardar imágenes.
 */
export function VehicleThumbIcon({ id, colors }: { readonly id: VehicleId; readonly colors: ZoneColors }) {
  const outline = { stroke: colors.details, strokeWidth: 1.4, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 48 24" aria-hidden="true" focusable="false" className="hud-thumb-icon">
      {id === "car" ? (
        <>
          <path d="M4 17h40v-4l-6-2-6-6H16l-6 6-6 2z" fill={colors.body} {...outline} />
          <path d="M17 7h14l4.5 4.5H12.5z" fill={colors.details} opacity="0.75" />
          <path d="M6 14.5h36" stroke={colors.accent} strokeWidth="1.2" />
          <circle cx="13" cy="18" r="3.5" fill={colors.details} />
          <circle cx="35" cy="18" r="3.5" fill={colors.details} />
          <circle cx="42.2" cy="13.6" r="1.2" fill={colors.lights} />
        </>
      ) : null}
      {id === "bike" ? (
        <>
          <circle cx="10" cy="16" r="5.5" fill="none" stroke={colors.details} strokeWidth="2.2" />
          <circle cx="38" cy="16" r="5.5" fill="none" stroke={colors.details} strokeWidth="2.2" />
          <path d="M10 16l8-9h9l5 4h6l-6 5z" fill={colors.body} {...outline} />
          <path d="M18 7l6 9h8" fill="none" stroke={colors.accent} strokeWidth="1.4" />
          <circle cx="37" cy="10.5" r="1.2" fill={colors.lights} />
        </>
      ) : null}
      {id === "truck" ? (
        <>
          <path d="M3 17V5h26v12z" fill={colors.body} {...outline} />
          <path d="M29 9h9l6 5v3H29z" fill={colors.body} {...outline} />
          <path d="M3 13h26" stroke={colors.accent} strokeWidth="1.2" />
          <circle cx="11" cy="18" r="3.2" fill={colors.details} />
          <circle cx="21" cy="18" r="3.2" fill={colors.details} />
          <circle cx="37" cy="18" r="3.2" fill={colors.details} />
          <circle cx="42.6" cy="14.6" r="1.1" fill={colors.lights} />
        </>
      ) : null}
      {id === "jet" ? (
        <>
          <path d="M3 12l10-2 6-7h4l-3 7 12-1 6-5h4l-3 8 3 8h-4l-6-5-12-1 3 7h-4l-6-7z" fill={colors.body} {...outline} />
          <path d="M8 12h28" stroke={colors.accent} strokeWidth="1.2" />
          <circle cx="5.5" cy="12" r="1.2" fill={colors.lights} />
        </>
      ) : null}
    </svg>
  );
}

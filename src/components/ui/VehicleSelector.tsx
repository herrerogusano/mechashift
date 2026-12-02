"use client";

import { useCallback, useId } from "react";

import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";
import { VEHICLE_IDS, VEHICLE_NAMES, VEHICLE_SOON_LABEL, type VehicleId } from "@/lib/vehicles";

import { useRadioGroupKeys } from "./radio-group";

/** Siluetas de la maqueta 05 (48 × 24). */
function VehicleIcon({ id }: { readonly id: VehicleId }) {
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

interface VehicleSelectorProps {
  readonly value: VehicleId;
  readonly isAvailable: (id: VehicleId) => boolean;
  readonly onChange: (id: VehicleId) => void;
}

/**
 * Selector de vehículo (atajos 1–4). Los vehículos sin rig registrado
 * aparecen desactivados (`aria-disabled`) con la indicación «Próximamente».
 */
export function VehicleSelector({ value, isAvailable, onChange }: VehicleSelectorProps) {
  const soonId = useId();
  const select = useCallback((id: VehicleId) => onChange(id), [onChange]);
  const { register, onKeyDown } = useRadioGroupKeys(VEHICLE_IDS, value, isAvailable, select);
  return (
    <aside className="hud-glass hud-side">
      <span id={soonId} hidden>
        {VEHICLE_SOON_LABEL}
      </span>
      <div className="hud-veh" role="radiogroup" aria-label="Vehículo" onKeyDown={onKeyDown}>
        {VEHICLE_IDS.map((id, index) => {
          const available = isAvailable(id);
          const checked = id === value;
          const shortcut = SHORTCUT_KEYS.vehicles[index] ?? "";
          return (
            <button
              key={id}
              ref={register(id)}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={available ? undefined : true}
              aria-describedby={available ? undefined : soonId}
              aria-keyshortcuts={shortcut}
              tabIndex={checked ? 0 : -1}
              title={available ? undefined : `${VEHICLE_NAMES[id]}: ${VEHICLE_SOON_LABEL.toLowerCase()}`}
              className="hud-veh-b"
              data-vehicle={id}
              onClick={() => {
                if (available) onChange(id);
              }}
            >
              <span className="hud-veh-num" aria-hidden="true">
                {shortcut}
              </span>
              <VehicleIcon id={id} />
              <span>{VEHICLE_NAMES[id]}</span>
              {available ? null : (
                <span className="hud-veh-soon" aria-hidden="true">
                  Pronto
                </span>
              )}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

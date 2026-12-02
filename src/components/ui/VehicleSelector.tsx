"use client";

import { useCallback, useId } from "react";

import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";
import { VEHICLE_IDS, VEHICLE_NAMES, VEHICLE_SOON_LABEL, type VehicleId } from "@/lib/vehicles";

import { useRadioGroupKeys } from "./radio-group";
import { VehicleIcon } from "./VehicleIcon";

interface VehicleSelectorProps {
  readonly value: VehicleId;
  readonly isAvailable: (id: VehicleId) => boolean;
  readonly onChange: (id: VehicleId) => void;
  /** Bloqueado mientras las piezas se mueven (como el selector de acabado). */
  readonly disabled: boolean;
}

const NEVER = () => false;

/**
 * Selector de vehículo (atajos 1–4). Los vehículos sin rig registrado
 * aparecen desactivados (`aria-disabled`) con la indicación «Próximamente».
 * Mientras las piezas se mueven, todas las opciones quedan desactivadas.
 */
export function VehicleSelector({ value, isAvailable, onChange, disabled }: VehicleSelectorProps) {
  const soonId = useId();
  const select = useCallback((id: VehicleId) => onChange(id), [onChange]);
  const { register, onKeyDown } = useRadioGroupKeys(VEHICLE_IDS, value, disabled ? NEVER : isAvailable, select);
  return (
    <aside className="hud-glass hud-side">
      <span id={soonId} hidden>
        {VEHICLE_SOON_LABEL}
      </span>
      <div className="hud-veh" role="radiogroup" aria-label="Vehículo" onKeyDown={onKeyDown}>
        {VEHICLE_IDS.map((id, index) => {
          const available = isAvailable(id);
          const enabled = available && !disabled;
          const checked = id === value;
          const shortcut = SHORTCUT_KEYS.vehicles[index] ?? "";
          return (
            <button
              key={id}
              ref={register(id)}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={enabled ? undefined : true}
              aria-describedby={available ? undefined : soonId}
              aria-keyshortcuts={shortcut}
              tabIndex={checked ? 0 : -1}
              title={available ? undefined : `${VEHICLE_NAMES[id]}: ${VEHICLE_SOON_LABEL.toLowerCase()}`}
              className="hud-veh-b"
              data-vehicle={id}
              onClick={() => {
                if (enabled) onChange(id);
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

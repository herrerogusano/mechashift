"use client";

import { FINISH_IDS, getFinish, type FinishId } from "@/lib/finishes";
import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";

import { FinishSwatch } from "../ui/FinishSwatch";
import { KeyHint } from "../ui/KeyHint";
import { useRadioGroupKeys } from "../ui/radio-group";

interface FinishSelectProps {
  readonly value: FinishId;
  readonly onChange: (id: FinishId) => void;
  /** Bloqueado mientras las piezas se mueven. */
  readonly disabled: boolean;
  /** Nombre completo del acabado activo junto al título (hoja de móvil). */
  readonly showActiveName?: boolean;
}

const ALWAYS = () => true;
const NEVER = () => false;

/**
 * Selector de acabado (estilo visual): grupo de siete opciones, cada una con
 * una miniatura del estilo (`FinishSwatch`) y su nombre a la vista, en el
 * cristal de la maqueta 05. Se distingue de las paletas rápidas, que son tiras
 * de cuatro colores dentro del editor de colores. La tecla A pasa al siguiente
 * acabado. Mientras las piezas se mueven, las opciones quedan desactivadas.
 */
export function FinishSelect({ value, onChange, disabled, showActiveName = false }: FinishSelectProps) {
  const { register, onKeyDown } = useRadioGroupKeys(FINISH_IDS, value, disabled ? NEVER : ALWAYS, onChange);
  return (
    <div className="hud-dock-group hud-finish">
      <h2 className="hud-dock-title">
        Acabado <KeyHint>{SHORTCUT_KEYS.nextFinish}</KeyHint>
        {showActiveName ? (
          <span className="hud-acab-name" aria-hidden="true">
            {getFinish(value).name}
          </span>
        ) : null}
      </h2>
      <div
        className="hud-acab"
        role="radiogroup"
        aria-label="Acabado"
        aria-keyshortcuts={SHORTCUT_KEYS.nextFinish}
        onKeyDown={onKeyDown}
      >
        {FINISH_IDS.map((id) => {
          const finish = getFinish(id);
          const checked = id === value;
          return (
            <button
              key={id}
              ref={register(id)}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={disabled ? true : undefined}
              aria-label={finish.name}
              title={finish.name}
              tabIndex={checked ? 0 : -1}
              className="hud-acab-b"
              data-finish-option={id}
              onClick={() => {
                if (!disabled) onChange(id);
              }}
            >
              <FinishSwatch finishId={id} className="hud-acab-thumb" />
              <span className="hud-acab-label" aria-hidden="true">
                {finish.shortName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import type { CSSProperties } from "react";

import { FINISH_IDS, getFinish, type FinishId } from "@/lib/finishes";
import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";

import { KeyHint } from "../ui/KeyHint";
import { useRadioGroupKeys } from "../ui/radio-group";

interface FinishSelectProps {
  readonly value: FinishId;
  readonly onChange: (id: FinishId) => void;
  /** Bloqueado mientras las piezas se mueven. */
  readonly disabled: boolean;
  /**
   * Nombre del acabado activo junto al título, en lugar de la etiqueta sobre
   * la opción marcada (hoja de móvil).
   */
  readonly showActiveName?: boolean;
}

const ALWAYS = () => true;
const NEVER = () => false;

/**
 * Selector de acabado de la maqueta 05: grupo de siete opciones circulares con
 * el nombre corto del activo encima. La tecla A pasa al siguiente acabado.
 * Mientras las piezas se mueven, las opciones quedan desactivadas.
 */
export function FinishSelect({ value, onChange, disabled, showActiveName = false }: FinishSelectProps) {
  const { register, onKeyDown } = useRadioGroupKeys(FINISH_IDS, value, disabled ? NEVER : ALWAYS, onChange);
  return (
    <div className="hud-dock-group">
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
          const style = { "--a": finish.ui.accent, "--b": finish.ui.swatch } as CSSProperties;
          return (
            <button
              key={id}
              ref={register(id)}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-disabled={disabled ? true : undefined}
              aria-label={finish.name}
              tabIndex={checked ? 0 : -1}
              className="hud-acab-b"
              style={style}
              data-finish-option={id}
              onClick={() => {
                if (!disabled) onChange(id);
              }}
            >
              <i aria-hidden="true" />
              <span className="hud-acab-tip" aria-hidden="true">
                {finish.shortName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useId } from "react";

import { FINISH_IDS, getFinish, type FinishId } from "@/lib/finishes";

interface FinishSelectProps {
  readonly value: FinishId;
  readonly onChange: (id: FinishId) => void;
  /** Bloqueado mientras las piezas se mueven. */
  readonly disabled: boolean;
  readonly foreground: string;
  readonly panel: string;
}

/**
 * Selector provisional del acabado (la interfaz definitiva es de la tarea 3).
 * La tecla A pasa al siguiente acabado.
 */
export function FinishSelect({ value, onChange, disabled, foreground, panel }: FinishSelectProps) {
  const id = useId();
  return (
    <div
      className="pointer-events-auto flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold backdrop-blur-md"
      style={{ background: panel, color: foreground }}
    >
      <label htmlFor={id}>Acabado</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-keyshortcuts="A"
        onChange={(event) => {
          const next = FINISH_IDS.find((finishId) => finishId === event.currentTarget.value);
          if (next) onChange(next);
        }}
        className="cursor-pointer rounded-md border border-current bg-transparent px-2 py-1 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:cursor-not-allowed disabled:opacity-70"
        style={{ color: foreground }}
      >
        {FINISH_IDS.map((finishId) => (
          <option key={finishId} value={finishId} style={{ color: "#111111", background: "#ffffff" }}>
            {getFinish(finishId).name}
          </option>
        ))}
      </select>
    </div>
  );
}

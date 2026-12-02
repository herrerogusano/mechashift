"use client";

import { useId, type Ref } from "react";

/** Paso del deslizador de diagnóstico. */
export const DEBUG_SLIDER_STEP = 0.001;

interface DebugPanelProps {
  readonly sliderRef: Ref<HTMLInputElement>;
  readonly outputRef: Ref<HTMLOutputElement>;
  /** Recursos de GPU vivos (`renderer.info`), que la escena actualiza cada pocos fotogramas. */
  readonly gpuRef: Ref<HTMLParagraphElement>;
  readonly onSeek: (progress: number) => void;
}

/**
 * Panel de diagnóstico (`?debug=1`): deslizador de progreso que fija cualquier
 * pose sin reproducir la animación (su valor sigue a la animación en curso) y
 * recursos de GPU vivos, para vigilar fugas al cambiar de acabado.
 */
export function DebugPanel({ sliderRef, outputRef, gpuRef, onSeek }: DebugPanelProps) {
  const id = useId();
  return (
    <div className="pointer-events-auto absolute right-4 top-4 z-10 w-64 rounded-xl border border-black/10 bg-white/85 px-4 py-3 text-sm text-[#2b2118] shadow-lg backdrop-blur-md sm:right-6 sm:top-6">
      <p className="font-semibold">Diagnóstico</p>
      <label htmlFor={id} className="mt-2 block">
        Progreso de la transformación
      </label>
      <div className="mt-1 flex items-center gap-3">
        <input
          id={id}
          ref={sliderRef}
          type="range"
          min={0}
          max={1}
          step={DEBUG_SLIDER_STEP}
          defaultValue={0}
          onChange={(event) => onSeek(Number(event.currentTarget.value))}
          className="w-full accent-[#2b2118] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b2118]"
        />
        <output ref={outputRef} htmlFor={id} className="w-12 text-right tabular-nums">
          0,000
        </output>
      </div>
      <p ref={gpuRef} data-testid="gpu-memory" className="mt-2 text-xs tabular-nums">
        Memoria de GPU: midiendo…
      </p>
    </div>
  );
}

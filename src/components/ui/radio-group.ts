"use client";

import { useCallback, useRef, type KeyboardEvent } from "react";

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown"]);
const PREV_KEYS = new Set(["ArrowLeft", "ArrowUp"]);

/**
 * Teclado de un grupo de opciones (patrón «radio group» de ARIA): una sola
 * opción en el orden de tabulación (la marcada) y las flechas pasan a la
 * siguiente o la anterior opción disponible, la enfocan y la eligen.
 */
export function useRadioGroupKeys<T extends string>(
  options: readonly T[],
  value: T,
  isEnabled: (option: T) => boolean,
  onSelect: (option: T) => void,
) {
  const refs = useRef(new Map<T, HTMLButtonElement>());

  const register = useCallback(
    (option: T) => (element: HTMLButtonElement | null) => {
      if (element) refs.current.set(option, element);
      else refs.current.delete(option);
    },
    [],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      const step = NEXT_KEYS.has(event.key) ? 1 : PREV_KEYS.has(event.key) ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      const start = options.indexOf(value);
      for (let i = 1; i <= options.length; i += 1) {
        const candidate = options[(start + step * i + options.length * i) % options.length];
        if (candidate === undefined || !isEnabled(candidate)) continue;
        refs.current.get(candidate)?.focus();
        onSelect(candidate);
        return;
      }
    },
    [options, value, isEnabled, onSelect],
  );

  return { register, onKeyDown };
}

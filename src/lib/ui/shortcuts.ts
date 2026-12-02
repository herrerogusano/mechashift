/**
 * Atajos de teclado de la pantalla principal: 1–4 (vehículo), A (siguiente
 * acabado), M (sonido), G (abrir o cerrar el hangar) y barra espaciadora
 * (transformar o volver).
 */

export type ShortcutAction =
  | { readonly kind: "vehicle"; readonly index: number }
  | { readonly kind: "next-finish" }
  | { readonly kind: "toggle-sound" }
  | { readonly kind: "toggle-hangar" }
  | { readonly kind: "transform" };

/** Teclas que muestra la interfaz junto a cada control. */
export const SHORTCUT_KEYS = {
  vehicles: ["1", "2", "3", "4"],
  nextFinish: "A",
  sound: "M",
  transform: "Space",
  hangar: "G",
} as const;

export interface KeyInput {
  readonly key: string;
  readonly code: string;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

const DIGIT_CODE = /^(?:Digit|Numpad)([1-4])$/;

/** Acción de una pulsación, o `null` si no es un atajo. */
export function shortcutFor(input: KeyInput): ShortcutAction | null {
  if (input.altKey || input.ctrlKey || input.metaKey) return null;
  if (input.code === "Space" || input.key === " ") return { kind: "transform" };
  const digit = DIGIT_CODE.exec(input.code)?.[1] ?? (/^[1-4]$/.test(input.key) ? input.key : undefined);
  if (digit) return { kind: "vehicle", index: Number(digit) - 1 };
  const key = input.key.toLowerCase();
  if (key === "a") return { kind: "next-finish" };
  if (key === "m") return { kind: "toggle-sound" };
  if (key === "g") return { kind: "toggle-hangar" };
  return null;
}

/**
 * Elementos donde las teclas se escriben o eligen un valor: ahí ningún atajo
 * actúa (campos de texto, selectores de color y demás `<input>`, listas y
 * áreas de texto).
 */
export const TYPING_SELECTOR = 'input, select, textarea, [contenteditable="true"], [contenteditable=""]';

/**
 * Elementos que ya reaccionan a la barra espaciadora por sí mismos (botones,
 * enlaces, casillas): ahí la barra los activa y no transforma.
 */
export const SPACE_HANDLED_SELECTOR =
  'button, a[href], summary, [role="button"], [role="radio"], [role="slider"], [role="checkbox"], [role="switch"]';

/** Selector que bloquea una acción cuando el foco está dentro de un elemento que lo cumple. */
export function blockingSelectorFor(action: ShortcutAction): string {
  return action.kind === "transform" ? `${TYPING_SELECTOR}, ${SPACE_HANDLED_SELECTOR}` : TYPING_SELECTOR;
}

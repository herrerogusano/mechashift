import { describe, expect, it } from "vitest";

import { blockingSelectorFor, shortcutFor, SPACE_HANDLED_SELECTOR, TYPING_SELECTOR, type KeyInput } from "./shortcuts";

function key(keyValue: string, code: string, modifiers: Partial<KeyInput> = {}): KeyInput {
  return { key: keyValue, code, altKey: false, ctrlKey: false, metaKey: false, ...modifiers };
}

describe("mapa de atajos", () => {
  it("1–4 eligen vehículo (fila de números y teclado numérico)", () => {
    expect(shortcutFor(key("1", "Digit1"))).toEqual({ kind: "vehicle", index: 0 });
    expect(shortcutFor(key("2", "Digit2"))).toEqual({ kind: "vehicle", index: 1 });
    expect(shortcutFor(key("3", "Numpad3"))).toEqual({ kind: "vehicle", index: 2 });
    expect(shortcutFor(key("4", "Digit4"))).toEqual({ kind: "vehicle", index: 3 });
    // Teclado AZERTY: la fila de números da símbolos, pero el código físico es el mismo.
    expect(shortcutFor(key("&", "Digit1"))).toEqual({ kind: "vehicle", index: 0 });
  });

  it("A (mayúscula o minúscula) pasa al siguiente acabado y M activa o desactiva el sonido", () => {
    expect(shortcutFor(key("a", "KeyA"))).toEqual({ kind: "next-finish" });
    expect(shortcutFor(key("A", "KeyA"))).toEqual({ kind: "next-finish" });
    expect(shortcutFor(key("m", "KeyM"))).toEqual({ kind: "toggle-sound" });
    expect(shortcutFor(key("M", "KeyM"))).toEqual({ kind: "toggle-sound" });
  });

  it("la barra espaciadora transforma o vuelve", () => {
    expect(shortcutFor(key(" ", "Space"))).toEqual({ kind: "transform" });
  });

  it("G (mayúscula o minúscula) abre o cierra el hangar", () => {
    expect(shortcutFor(key("g", "KeyG"))).toEqual({ kind: "toggle-hangar" });
    expect(shortcutFor(key("G", "KeyG"))).toEqual({ kind: "toggle-hangar" });
    expect(shortcutFor(key("g", "KeyG", { ctrlKey: true }))).toBeNull();
  });

  it("0, 5–9 y otras letras no son atajos", () => {
    for (const [k, code] of [
      ["0", "Digit0"],
      ["5", "Digit5"],
      ["9", "Numpad9"],
      ["b", "KeyB"],
      ["Enter", "Enter"],
    ] as const) {
      expect(shortcutFor(key(k, code)), k).toBeNull();
    }
  });

  it("con Ctrl, Alt o Meta no es un atajo (no roba Ctrl+A, Ctrl+M…)", () => {
    expect(shortcutFor(key("a", "KeyA", { ctrlKey: true }))).toBeNull();
    expect(shortcutFor(key("m", "KeyM", { metaKey: true }))).toBeNull();
    expect(shortcutFor(key("1", "Digit1", { altKey: true }))).toBeNull();
  });

  it("los campos de texto y de color bloquean todos los atajos; los botones solo la barra espaciadora", () => {
    expect(TYPING_SELECTOR).toContain("input");
    for (const action of [
      { kind: "vehicle", index: 0 },
      { kind: "next-finish" },
      { kind: "toggle-sound" },
      { kind: "toggle-hangar" },
    ] as const) {
      expect(blockingSelectorFor(action)).toBe(TYPING_SELECTOR);
    }
    expect(blockingSelectorFor({ kind: "transform" })).toContain(TYPING_SELECTOR);
    expect(blockingSelectorFor({ kind: "transform" })).toContain(SPACE_HANDLED_SELECTOR);
    expect(SPACE_HANDLED_SELECTOR).toContain('[role="radio"]');
  });
});

import { describe, expect, it } from "vitest";

import { isWebGL2Available } from "./webgl";

describe("isWebGL2Available", () => {
  it("devuelve true cuando el lienzo crea un contexto webgl2", () => {
    expect(isWebGL2Available(() => ({ getContext: () => ({}) }))).toBe(true);
  });

  it("devuelve false cuando el navegador no da contexto webgl2", () => {
    expect(isWebGL2Available(() => ({ getContext: () => null }))).toBe(false);
  });

  it("devuelve false si crear el lienzo o el contexto lanza una excepción", () => {
    expect(
      isWebGL2Available(() => {
        throw new Error("sin DOM");
      }),
    ).toBe(false);
    expect(
      isWebGL2Available(() => ({
        getContext: () => {
          throw new Error("contexto bloqueado");
        },
      })),
    ).toBe(false);
  });
});

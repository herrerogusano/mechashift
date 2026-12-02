import { describe, expect, it } from "vitest";

import { parseSupabaseEnv, SUPABASE_ENV_NAMES } from "./env";
import { hasSessionCookie } from "./proxy";

describe("configuración pública de Supabase", () => {
  it("necesita la URL y la clave publicable", () => {
    expect(parseSupabaseEnv("https://proyecto.supabase.co", "sb_publishable_xyz")).toEqual({
      url: "https://proyecto.supabase.co",
      publishableKey: "sb_publishable_xyz",
    });
    expect(parseSupabaseEnv(" https://proyecto.supabase.co ", " clave ")).toEqual({
      url: "https://proyecto.supabase.co",
      publishableKey: "clave",
    });
  });

  it.each([
    [undefined, undefined],
    ["https://proyecto.supabase.co", undefined],
    [undefined, "clave"],
    ["", "clave"],
    ["https://proyecto.supabase.co", "   "],
  ])("sin alguna de las dos (%j, %j) no hay hangar", (url, key) => {
    expect(parseSupabaseEnv(url, key)).toBeNull();
  });

  it("solo usa variables públicas (nunca una clave secreta)", () => {
    expect(SUPABASE_ENV_NAMES).toEqual(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
  });
});

describe("cookie de sesión en el proxy", () => {
  it("reconoce la cookie de sesión de Supabase, entera o troceada", () => {
    expect(hasSessionCookie(["sb-abcdefgh-auth-token"])).toBe(true);
    expect(hasSessionCookie(["otra", "sb-abcdefgh-auth-token.0", "sb-abcdefgh-auth-token.1"])).toBe(true);
  });

  it("sin cookie de sesión no hace nada (ni red)", () => {
    expect(hasSessionCookie([])).toBe(false);
    expect(hasSessionCookie(["_ga", "theme", "sb-abcdefgh-code-verifier"])).toBe(false);
  });
});

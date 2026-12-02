import { describe, expect, it } from "vitest";

import { AUTH_MESSAGES, authErrorMessage, PASSWORD_MIN_LENGTH, validateCredentials } from "./auth";

describe("validación de correo y contraseña", () => {
  it("acepta un correo con acentos en la parte local y una contraseña cualquiera al entrar", () => {
    expect(validateCredentials({ email: "piloto.núñez@ejemplo.es", password: "x" }, "sign-in")).toEqual({});
    expect(validateCredentials({ email: "  piloto@ejemplo.com  ", password: "123" }, "sign-in")).toEqual({});
  });

  it.each([
    ["", AUTH_MESSAGES.emailRequired],
    ["   ", AUTH_MESSAGES.emailRequired],
    ["piloto", AUTH_MESSAGES.emailInvalid],
    ["piloto@", AUTH_MESSAGES.emailInvalid],
    ["piloto@ejemplo", AUTH_MESSAGES.emailInvalid],
    ["pi loto@ejemplo.com", AUTH_MESSAGES.emailInvalid],
  ])("rechaza el correo %j", (email, message) => {
    expect(validateCredentials({ email, password: "secreta" }, "sign-in").email).toBe(message);
  });

  it("exige contraseña", () => {
    expect(validateCredentials({ email: "a@b.es", password: "" }, "sign-in").password).toBe(
      AUTH_MESSAGES.passwordRequired,
    );
  });

  it(`al crear cuenta exige al menos ${PASSWORD_MIN_LENGTH} caracteres`, () => {
    expect(validateCredentials({ email: "a@b.es", password: "12345" }, "sign-up").password).toBe(
      AUTH_MESSAGES.passwordShort,
    );
    expect(validateCredentials({ email: "a@b.es", password: "123456" }, "sign-up")).toEqual({});
    // Al entrar no se comprueba la longitud: la decide la cuenta existente.
    expect(validateCredentials({ email: "a@b.es", password: "12345" }, "sign-in")).toEqual({});
  });
});

describe("mensajes de error de Supabase Auth en español", () => {
  it.each([
    [{ code: "invalid_credentials", status: 400 }, AUTH_MESSAGES.invalidCredentials],
    [{ code: "user_already_exists", status: 422 }, AUTH_MESSAGES.alreadyRegistered],
    [{ code: "email_exists", status: 422 }, AUTH_MESSAGES.alreadyRegistered],
    [{ code: "weak_password", status: 422 }, AUTH_MESSAGES.passwordWeak],
    [{ code: "email_address_invalid", status: 400 }, AUTH_MESSAGES.emailInvalid],
    [{ code: "validation_failed", status: 400 }, AUTH_MESSAGES.emailInvalid],
    [{ code: "over_request_rate_limit", status: 429 }, AUTH_MESSAGES.rateLimited],
    [{ code: "signup_disabled", status: 422 }, AUTH_MESSAGES.signupDisabled],
    [{ code: "email_not_confirmed", status: 400 }, AUTH_MESSAGES.emailNotConfirmed],
    [{ name: "AuthRetryableFetchError", status: 0 }, AUTH_MESSAGES.network],
    [{ status: 429 }, AUTH_MESSAGES.rateLimited],
    [{ code: "algo_nuevo", status: 500 }, AUTH_MESSAGES.unknown],
    [null, AUTH_MESSAGES.unknown],
    ["texto", AUTH_MESSAGES.unknown],
  ])("%j → mensaje en español", (error, message) => {
    expect(authErrorMessage(error)).toBe(message);
  });

  it("ningún mensaje está en inglés ni vacío", () => {
    for (const message of Object.values(AUTH_MESSAGES)) {
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toMatch(/\b(the|password|email|invalid|error)\b/i);
    }
  });
});

/**
 * Inicio de sesión y registro con correo y contraseña: validación previa en el
 * cliente y mensajes de error en español a partir de los códigos de Supabase
 * Auth (`AuthError.code`).
 */

export type AuthMode = "sign-in" | "sign-up";

/** Longitud mínima de la contraseña (la de Supabase Auth por defecto). */
export const PASSWORD_MIN_LENGTH = 6;

export const AUTH_MESSAGES = {
  emailRequired: "Escribe tu correo electrónico.",
  emailInvalid: "Escribe un correo electrónico válido, por ejemplo piloto@ejemplo.com.",
  passwordRequired: "Escribe tu contraseña.",
  passwordShort: `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
  passwordWeak: "La contraseña es demasiado débil. Usa una más larga, con letras y números.",
  invalidCredentials: "Correo o contraseña incorrectos.",
  alreadyRegistered: "Ya existe una cuenta con este correo. Entra con tu contraseña.",
  rateLimited: "Demasiados intentos seguidos. Espera un momento y vuelve a probar.",
  signupDisabled: "El registro de cuentas nuevas está desactivado.",
  emailNotConfirmed: "Tu cuenta aún no está confirmada.",
  network: "No se ha podido conectar con el servidor. Comprueba la conexión y vuelve a probar.",
  unknown: "No se ha podido completar la operación. Vuelve a probar.",
} as const;

export interface Credentials {
  readonly email: string;
  readonly password: string;
}

export interface CredentialErrors {
  readonly email?: string;
  readonly password?: string;
}

/** Comprobación de formato sencilla: algo@algo.dominio, sin espacios. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Errores de los campos antes de llamar a Supabase (vacío si no hay). */
export function validateCredentials(credentials: Credentials, mode: AuthMode): CredentialErrors {
  const email = credentials.email.trim();
  const errors: { email?: string; password?: string } = {};
  if (email.length === 0) errors.email = AUTH_MESSAGES.emailRequired;
  else if (!EMAIL_PATTERN.test(email)) errors.email = AUTH_MESSAGES.emailInvalid;

  if (credentials.password.length === 0) errors.password = AUTH_MESSAGES.passwordRequired;
  else if (mode === "sign-up" && credentials.password.length < PASSWORD_MIN_LENGTH) {
    errors.password = AUTH_MESSAGES.passwordShort;
  }
  return errors;
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

/** Mensaje en español para un error de Supabase Auth. */
export function authErrorMessage(error: unknown): string {
  const code = field(error, "code");
  const name = field(error, "name");
  const status = field(error, "status");

  switch (code) {
    case "invalid_credentials":
      return AUTH_MESSAGES.invalidCredentials;
    case "user_already_exists":
    case "email_exists":
      return AUTH_MESSAGES.alreadyRegistered;
    case "weak_password":
      return AUTH_MESSAGES.passwordWeak;
    case "email_address_invalid":
    case "validation_failed":
      return AUTH_MESSAGES.emailInvalid;
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return AUTH_MESSAGES.rateLimited;
    case "signup_disabled":
      return AUTH_MESSAGES.signupDisabled;
    case "email_not_confirmed":
      return AUTH_MESSAGES.emailNotConfirmed;
    default:
      break;
  }
  if (name === "AuthRetryableFetchError" || status === 0) return AUTH_MESSAGES.network;
  if (status === 429) return AUTH_MESSAGES.rateLimited;
  return AUTH_MESSAGES.unknown;
}

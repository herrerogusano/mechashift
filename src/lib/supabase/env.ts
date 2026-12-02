/**
 * Configuración pública de Supabase: URL del proyecto y clave publicable.
 *
 * Next.js sustituye `process.env.NEXT_PUBLIC_*` por su valor al compilar, así
 * que se leen con acceso literal (no dinámico). Sin las dos variables, el
 * hangar no está disponible y el resto de la aplicación funciona igual.
 */

export interface SupabaseEnv {
  readonly url: string;
  readonly publishableKey: string;
}

/** Nombres de las variables (para mensajes y documentación; nunca sus valores). */
export const SUPABASE_ENV_NAMES = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] as const;

/** Configuración a partir de dos valores crudos, o `null` si falta alguno. */
export function parseSupabaseEnv(url: string | undefined, publishableKey: string | undefined): SupabaseEnv | null {
  const cleanUrl = url?.trim();
  const cleanKey = publishableKey?.trim();
  if (!cleanUrl || !cleanKey) return null;
  return { url: cleanUrl, publishableKey: cleanKey };
}

export function supabaseEnv(): SupabaseEnv | null {
  return parseSupabaseEnv(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { supabaseEnv } from "./env";

/**
 * Cliente de Supabase para código de servidor (Server Components, Server
 * Functions y Route Handlers), con la sesión de las cookies de la petición y
 * la clave publicable. Se crea uno por petición; nunca en una variable global.
 *
 * Para autorizar en el servidor se usa `supabase.auth.getClaims()` (verifica
 * la firma del token), nunca `getSession()`, que solo lee la cookie. La
 * seguridad de los datos la garantiza RLS en cualquier caso.
 *
 * `null` si el proyecto no está configurado.
 */
export async function createServerSupabase(): Promise<SupabaseClient | null> {
  const env = supabaseEnv();
  if (!env) return null;
  const cookieStore = await cookies();
  return createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Llamado desde un Server Component, que no puede escribir cookies: el `proxy`
          // ya refresca la sesión en cada petición.
        }
      },
    },
  });
}

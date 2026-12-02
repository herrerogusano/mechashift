import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { supabaseEnv } from "./env";

/** `true` si la petición lleva la cookie de sesión de Supabase (`sb-<ref>-auth-token`, quizá troceada). */
export function hasSessionCookie(names: readonly string[]): boolean {
  return names.some((name) => name.startsWith("sb-") && name.includes("-auth-token"));
}

/**
 * Refresca la sesión de Supabase en cada petición (mecanismo `proxy` de
 * Next 16): `getClaims()` valida el token y, si ha caducado, lo renueva; las
 * cookies nuevas pasan a los Server Components (`request.cookies`) y al
 * navegador (`response.cookies`), junto con las cabeceras que impiden que una
 * CDN guarde la respuesta con la sesión.
 *
 * Sin configuración de Supabase o sin cookie de sesión no hace nada (ni red).
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const env = supabaseEnv();
  if (!env || !hasSessionCookie(request.cookies.getAll().map((cookie) => cookie.name))) return response;

  const supabase = createServerClient(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Nada entre la creación del cliente y `getClaims()`: es lo que refresca el token.
  await supabase.auth.getClaims();

  return response;
}

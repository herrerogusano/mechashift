"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabaseEnv } from "./env";

/**
 * Cliente de Supabase del navegador (sesión en cookies, compartidas con el
 * `proxy`), creado con la clave publicable. `createBrowserClient` ya devuelve
 * siempre la misma instancia. `null` si el proyecto no está configurado.
 */
export function getBrowserSupabase(): SupabaseClient | null {
  const env = supabaseEnv();
  if (!env) return null;
  return createBrowserClient(env.url, env.publishableKey);
}

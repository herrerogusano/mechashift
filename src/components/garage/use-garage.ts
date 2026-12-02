"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { supabaseBackend } from "@/lib/garage/backend";
import { GarageStore, type GarageState } from "@/lib/garage/store";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { supabaseEnv } from "@/lib/supabase/env";

function createStore(): GarageStore {
  // La configuración pública se conoce igual en el servidor y en el navegador (se fija al
  // compilar), así que el estado inicial («unavailable» o «loading») coincide en la hidratación.
  if (!supabaseEnv()) return new GarageStore(null);
  return new GarageStore(() => {
    const client = getBrowserSupabase();
    return client ? supabaseBackend(client) : null;
  });
}

/** Almacén del hangar de la página y su estado actual. */
export function useGarage(): { readonly store: GarageStore; readonly state: GarageState } {
  const [store] = useState(createStore);
  useEffect(() => store.start(), [store]);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { store, state };
}

import type { NextRequest } from "next/server";

import { updateSession } from "@/lib/supabase/proxy";

/** Refresco de la sesión de Supabase en cada navegación (ver `src/lib/supabase/proxy.ts`). */
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Todo salvo los recursos estáticos de Next y los archivos con extensión de imagen o fuente.
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};

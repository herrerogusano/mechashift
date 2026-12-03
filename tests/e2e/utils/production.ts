/**
 * Pruebas contra producción (`npm run e2e:prod`, con `BASE_URL` apuntando al
 * despliegue): un subconjunto de la suite marcado con esta etiqueta. Cubre la
 * carga sin errores de consola, los cuatro vehículos transformándose y
 * volviendo, el cambio de color, el hangar con sesión y axe, en escritorio y
 * en móvil. Las mismas pruebas se ejecutan en la suite completa; la etiqueta
 * solo las selecciona.
 *
 * Las del hangar con sesión borran lo que crean (prefijo `E2E `): el hangar del
 * usuario de prueba queda vacío.
 */
export const PRODUCTION_TAG = "@produccion";

/** Detalles de una prueba del subconjunto de producción, con otras etiquetas si las lleva. */
export function productionDetails(...tags: string[]): { tag: string[] } {
  return { tag: [...tags, PRODUCTION_TAG] };
}

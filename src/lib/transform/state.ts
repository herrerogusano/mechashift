/**
 * Estado observable de la transformación. El contenedor de la escena lo expone
 * en `data-transform-state`; las pruebas E2E dependen de estos valores.
 */
export const TRANSFORM_STATES = ["vehicle", "transforming", "robot", "reverting"] as const;

export type TransformState = (typeof TRANSFORM_STATES)[number];

/** Estado de reposo para un progreso fijado sin animación (diagnóstico). */
export function restingState(progress: number): TransformState {
  return progress >= 1 ? "robot" : "vehicle";
}

/** Las piezas se están moviendo (ida o vuelta). */
export function isMoving(state: TransformState): boolean {
  return state === "transforming" || state === "reverting";
}

/** Objetivo del botón Transformar/Volver según el estado actual: 1 = robot, 0 = vehículo. */
export function toggleTarget(state: TransformState): 0 | 1 {
  return state === "vehicle" || state === "reverting" ? 1 : 0;
}

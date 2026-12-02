"use client";

import type { Ref } from "react";

import type { TransformState } from "@/lib/transform/state";

/** Nombre visible de cada estado de la transformación. */
export const STATE_LABELS: Readonly<Record<TransformState, string>> = {
  vehicle: "Vehículo",
  transforming: "Transformando",
  robot: "Robot",
  reverting: "Volviendo",
};

interface TelemetryProps {
  readonly state: TransformState;
  readonly transformCount: number;
  readonly finishName: string;
  /** Barra de progreso de la transformación; la escena ajusta su anchura en cada fotograma. */
  readonly progressRef: Ref<HTMLSpanElement>;
}

/**
 * Panel de telemetría (maqueta 05): estado, transformaciones completas de la
 * sesión y acabado activo. El estado se anuncia con una región `aria-live`
 * cortés.
 */
export function Telemetry({ state, transformCount, finishName, progressRef }: TelemetryProps) {
  return (
    <section className="hud-glass hud-tele" aria-label="Telemetría" data-testid="telemetry">
      <div className="hud-tele-row hud-tele-state">
        <span>Estado</span>
        <b role="status" aria-live="polite" data-testid="telemetry-state">
          {STATE_LABELS[state]}
        </b>
      </div>
      <div className="hud-tele-row">
        <span>Transformaciones</span>
        <b data-testid="telemetry-count">{transformCount}</b>
      </div>
      <div className="hud-tele-row hud-tele-finish">
        <span>Acabado</span>
        <b data-testid="telemetry-finish">{finishName}</b>
      </div>
      <span className="hud-tele-bar" aria-hidden="true">
        <span ref={progressRef} />
      </span>
    </section>
  );
}

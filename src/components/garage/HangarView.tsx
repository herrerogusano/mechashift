"use client";

import type { CSSProperties, Ref } from "react";

import { getFinish } from "@/lib/finishes";
import { GARAGE_LIMIT, type GarageVehicle } from "@/lib/garage/schema";
import { buildSlots, transformCountLabel, twoDigits } from "@/lib/garage/slots";
import type { GarageState } from "@/lib/garage/store";
import { COLOR_ZONES, ZONE_LABELS } from "@/lib/ui/colors";
import { VEHICLE_NAMES } from "@/lib/vehicles";

import { VehicleThumbIcon } from "../ui/VehicleIcon";

interface HangarViewProps {
  readonly state: GarageState;
  readonly headingRef: Ref<HTMLHeadingElement>;
  /** Cargar no está disponible mientras las piezas se mueven. */
  readonly loadDisabled: boolean;
  readonly onLoad: (entry: GarageVehicle) => void;
  readonly onDelete: (entry: GarageVehicle) => void;
  readonly onSignIn: () => void;
  readonly onRetry: () => void;
}

function subtitle(state: GarageState): string {
  switch (state.status) {
    case "unavailable":
      return "El hangar no está disponible en este momento. Puedes seguir usando el taller sin guardar.";
    case "loading":
      return "Comprobando la sesión…";
    case "signed-out":
      return "Entra para guardar tus vehículos y cargarlos cuando quieras.";
    case "signed-in":
      return "Carga un vehículo para seguir transformándolo.";
  }
}

/**
 * Vista «Hangar» (maqueta 05, vista «Garaje»): contador «NN / 20» y los 20
 * huecos numerados; los ocupados con miniatura, nombre, «Vehículo · Acabado»,
 * los cuatro colores, el contador de transformaciones y los botones Cargar y
 * Borrar.
 */
export function HangarView({ state, headingRef, loadDisabled, onLoad, onDelete, onSignIn, onRetry }: HangarViewProps) {
  const entries = state.status === "signed-in" ? state.entries : [];
  const slots = buildSlots(entries);
  const busy = state.status === "loading" || state.listStatus === "loading";

  return (
    <section className="hud-glass hud-panel" aria-labelledby="hangar-title" aria-busy={busy} data-testid="hangar">
      <div className="hud-panel-head">
        <div>
          <h2 id="hangar-title" ref={headingRef} tabIndex={-1}>
            Hangar
          </h2>
          <p>{subtitle(state)}</p>
          {state.status === "signed-out" ? (
            <button type="button" className="hud-btn-inline" onClick={onSignIn}>
              Entrar o crear cuenta
            </button>
          ) : null}
          {state.listStatus === "error" && state.listMessage ? (
            <p className="hud-form-error" role="alert">
              {state.listMessage}{" "}
              <button type="button" className="hud-btn-inline" onClick={onRetry}>
                Reintentar
              </button>
            </p>
          ) : null}
        </div>
        <p className="hud-panel-count" data-testid="hangar-count">
          <span aria-hidden="true">
            {twoDigits(entries.length)}
            <small> / {GARAGE_LIMIT}</small>
          </span>
          <span className="hud-sr-only">
            {entries.length} de {GARAGE_LIMIT} huecos ocupados
          </span>
        </p>
      </div>
      <ol className="hud-slots" aria-label="Huecos del hangar">
        {slots.map((slot) => {
          if (slot.kind === "filled") {
            return (
              <li key={slot.entry.id} className="hud-slot">
                <HangarCard
                  entry={slot.entry}
                  number={slot.number}
                  active={slot.entry.id === state.activeId}
                  loadDisabled={loadDisabled}
                  onLoad={onLoad}
                  onDelete={onDelete}
                />
              </li>
            );
          }
          return (
            <li key={`slot-${slot.number}`} className={`hud-slot is-${slot.kind}`}>
              <span className="hud-slot-num" aria-hidden="true">
                {twoDigits(slot.number)}
              </span>
              {slot.kind === "next" ? (
                <div className="hud-slot-next">
                  <h3>Hueco libre</h3>
                  <p>Guarda tu próximo vehículo</p>
                  <span className="hud-sr-only">Hueco {slot.number}</span>
                </div>
              ) : (
                <span className="hud-slot-free">
                  <span aria-hidden="true">libre</span>
                  <span className="hud-sr-only">Hueco {slot.number} libre</span>
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

interface HangarCardProps {
  readonly entry: GarageVehicle;
  readonly number: number;
  readonly active: boolean;
  readonly loadDisabled: boolean;
  readonly onLoad: (entry: GarageVehicle) => void;
  readonly onDelete: (entry: GarageVehicle) => void;
}

function HangarCard({ entry, number, active, loadDisabled, onLoad, onDelete }: HangarCardProps) {
  const finish = getFinish(entry.finish);
  const titleId = `hangar-card-${entry.id}`;
  return (
    <article className="hud-card" aria-labelledby={titleId} data-garage-id={entry.id} data-active={active || undefined}>
      <span className="hud-slot-num" aria-hidden="true">
        {twoDigits(number)}
      </span>
      <div className="hud-thumb" style={{ background: finish.background }} aria-hidden="true" data-thumb-vehicle={entry.vehicle}>
        <VehicleThumbIcon id={entry.vehicle} colors={entry.colors} />
      </div>
      <div className="hud-card-meta">
        <h3 id={titleId}>{entry.name}</h3>
        <p className="hud-card-sub">
          {VEHICLE_NAMES[entry.vehicle]} · {finish.shortName}
          {active ? <span className="hud-card-badge"> · En el taller</span> : null}
        </p>
        <span className="hud-dots" aria-hidden="true">
          {COLOR_ZONES.map((zone) => (
            <i key={zone} style={{ "--c": entry.colors[zone] } as CSSProperties} />
          ))}
        </span>
        <span className="hud-sr-only">
          {`Colores: ${COLOR_ZONES.map((zone) => `${ZONE_LABELS[zone].toLowerCase()} ${entry.colors[zone]}`).join(", ")}.`}
        </span>
        <p className="hud-card-count" data-testid="hangar-card-count">
          {transformCountLabel(entry.transformCount)}
        </p>
      </div>
      <div className="hud-card-acts">
        <button
          type="button"
          className="hud-act-load"
          aria-label={`Cargar ${entry.name}`}
          aria-disabled={loadDisabled || undefined}
          title={loadDisabled ? "Espera a que termine la transformación" : undefined}
          onClick={() => {
            if (!loadDisabled) onLoad(entry);
          }}
        >
          Cargar
        </button>
        <button
          type="button"
          className="hud-act-del"
          aria-label={`Borrar ${entry.name}`}
          data-delete-id={entry.id}
          onClick={() => onDelete(entry)}
        >
          Borrar
        </button>
      </div>
    </article>
  );
}

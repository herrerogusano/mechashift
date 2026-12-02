"use client";

import { useId, useRef, useState, type CSSProperties, type FormEvent } from "react";

import type { ZoneColors } from "@/lib/finishes/types";
import { GARAGE_NAME_MAX_LENGTH, nameLength, normalizeGarageName } from "@/lib/garage/schema";
import type { SaveResult } from "@/lib/garage/store";
import { COLOR_ZONES, ZONE_LABELS } from "@/lib/ui/colors";

import { CloseIcon } from "./CloseIcon";
import { Modal } from "./Modal";

interface SaveDialogProps {
  /** «Coche · Low-poly». */
  readonly summary: string;
  readonly colors: ZoneColors;
  readonly onSave: (name: string) => Promise<SaveResult>;
  readonly onSaved: (name: string) => void;
  readonly onClose: () => void;
}

/** Diálogo «Guardar en el hangar»: nombre (1–40 caracteres) de la combinación actual. */
export function SaveDialog({ summary, colors, onSave, onSaved, onClose }: SaveDialogProps) {
  const titleId = useId();
  const textId = useId();
  const nameId = useId();
  const hintId = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const length = nameLength(normalizeGarageName(name));

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await onSave(name);
    setBusy(false);
    if (result.ok) {
      onSaved(result.entry.name);
      return;
    }
    const nameError = result.fieldErrors.name ?? null;
    setFieldError(nameError);
    const otherErrors = Object.entries(result.fieldErrors)
      .filter(([field]) => field !== "name")
      .map(([, text]) => text);
    setMessage(result.message ?? (otherErrors.length > 0 ? otherErrors.join(" ") : null));
    if (nameError) inputRef.current?.focus();
  };

  return (
    <Modal labelledBy={titleId} describedBy={textId} onClose={onClose} initialFocus={inputRef} className="hud-save-dialog" testId="save-dialog">
      <button type="button" className="hud-modal-close" aria-label="Cerrar" onClick={onClose}>
        <CloseIcon />
      </button>
      <h2 id={titleId}>Guardar en el hangar</h2>
      <div id={textId} className="hud-save-summary">
        <span>{summary}</span>
        <span className="hud-dots" aria-hidden="true">
          {COLOR_ZONES.map((zone) => (
            <i key={zone} style={{ "--c": colors[zone] } as CSSProperties} />
          ))}
        </span>
        <span className="hud-sr-only">
          {`Colores: ${COLOR_ZONES.map((zone) => `${ZONE_LABELS[zone].toLowerCase()} ${colors[zone]}`).join(", ")}.`}
        </span>
      </div>
      <form className="hud-auth-form" noValidate onSubmit={(event) => void onSubmit(event)}>
        <div className="hud-field">
          <label htmlFor={nameId}>Nombre del vehículo</label>
          <input
            ref={inputRef}
            id={nameId}
            type="text"
            name="name"
            autoComplete="off"
            enterKeyHint="done"
            value={name}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? `${errorId} ${hintId}` : hintId}
            onChange={(event) => {
              setName(event.currentTarget.value);
              setFieldError(null);
            }}
          />
          <p id={hintId} className="hud-field-hint">
            De 1 a {GARAGE_NAME_MAX_LENGTH} caracteres ·{" "}
            <span className={length > GARAGE_NAME_MAX_LENGTH ? "is-over" : undefined}>
              {length} / {GARAGE_NAME_MAX_LENGTH}
            </span>
          </p>
          {fieldError ? (
            <p id={errorId} className="hud-field-error" role="alert">
              {fieldError}
            </p>
          ) : null}
        </div>
        {message ? (
          <p className="hud-form-error" role="alert">
            {message}
          </p>
        ) : null}
        <div className="hud-modal-actions">
          <button type="button" className="hud-btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="hud-btn-primary" aria-disabled={busy || undefined}>
            {busy ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

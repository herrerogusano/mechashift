"use client";

import { useId, useRef, useState } from "react";

import { Modal } from "./Modal";

interface ConfirmDeleteDialogProps {
  readonly name: string;
  readonly onConfirm: () => Promise<string | null>;
  readonly onClose: () => void;
  readonly returnFocus: () => HTMLElement | null;
}

/** Confirmación accesible (`alertdialog`) antes de borrar un vehículo del hangar. */
export function ConfirmDeleteDialog({ name, onConfirm, onClose, returnFocus }: ConfirmDeleteDialogProps) {
  const titleId = useId();
  const textId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    const error = await onConfirm();
    setBusy(false);
    setMessage(error);
  };

  return (
    <Modal
      role="alertdialog"
      labelledBy={titleId}
      describedBy={textId}
      onClose={onClose}
      initialFocus={cancelRef}
      returnFocus={returnFocus}
      className="hud-confirm"
      testId="confirm-delete"
    >
      <h2 id={titleId}>¿Borrar «{name}»?</h2>
      <p id={textId}>Se borrará del hangar con su acabado, sus colores y su contador. No se puede deshacer.</p>
      {message ? (
        <p className="hud-form-error" role="alert">
          {message}
        </p>
      ) : null}
      <div className="hud-modal-actions">
        <button ref={cancelRef} type="button" className="hud-btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="hud-btn-danger" aria-disabled={busy || undefined} onClick={() => void confirm()}>
          {busy ? "Borrando…" : "Borrar"}
        </button>
      </div>
    </Modal>
  );
}

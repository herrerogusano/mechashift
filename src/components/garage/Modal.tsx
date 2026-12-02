"use client";

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => !element.closest("[hidden]") && element.getClientRects().length > 0,
  );
}

interface ModalProps {
  readonly labelledBy: string;
  readonly describedBy?: string;
  /** `alertdialog` para confirmaciones: no se cierra al pulsar fuera. */
  readonly role?: "dialog" | "alertdialog";
  readonly className?: string;
  readonly onClose: () => void;
  /** Elemento que recibe el foco al abrir (por defecto, el primero enfocable). */
  readonly initialFocus?: RefObject<HTMLElement | null>;
  /**
   * Elemento que recibe el foco al cerrar. Por defecto, el que lo tenía al
   * abrir, si sigue en la página.
   */
  readonly returnFocus?: () => HTMLElement | null;
  readonly testId?: string;
  readonly children: ReactNode;
}

/**
 * Ventana modal sobre `<dialog>` con `showModal()`: el resto de la página
 * queda inerte y el diálogo va en la capa superior. Además, el tabulador da
 * la vuelta dentro del diálogo (foco atrapado), Escape lo cierra y, al
 * cerrarse, el foco vuelve al control que lo abrió.
 */
export function Modal({
  labelledBy,
  describedBy,
  role = "dialog",
  className,
  onClose,
  initialFocus,
  returnFocus,
  testId,
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const returnFocusRef = useRef(returnFocus);
  useEffect(() => {
    onCloseRef.current = onClose;
    returnFocusRef.current = returnFocus;
  });

  /** Control que tenía el foco al abrir (adonde vuelve al cerrar, salvo `returnFocus`). */
  const openerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    const target = initialFocus?.current ?? focusableIn(dialog)[0] ?? dialog;
    target.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
    // Solo al abrir y cerrar: el foco inicial no se recalcula en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Devolución del foco al cerrar, en la limpieza de un efecto pasivo: se ejecuta en cuanto
  // termina el commit (de forma síncrona tras una pulsación o un clic), cuando el DOM ya refleja
  // el cierre (por ejemplo, el botón Guardar vuelve a ser visible). No se aplaza a un
  // `requestAnimationFrame`: con fotogramas lentos llegaba después de que el usuario hubiera
  // movido el foco (G abría el hangar y el foco volvía al ☰). Si se ha abierto otra ventana en
  // el mismo commit (Entrar → Guardar), el foco se queda en ella.
  useEffect(
    () => () => {
      const opener = openerRef.current;
      const back = returnFocusRef.current?.() ?? (opener?.isConnected ? opener : null);
      if (back && !document.querySelector("dialog[open]")) back.focus();
    },
    [],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const items = focusableIn(dialog);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      role={role === "alertdialog" ? "alertdialog" : undefined}
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={`hud-glass hud-modal ${className ?? ""}`}
      data-testid={testId}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onCloseRef.current();
      }}
      onClick={(event) => {
        // Clic en el fondo (fuera de la caja del diálogo): cierra, salvo en las confirmaciones.
        if (role === "alertdialog" || event.target !== dialogRef.current) return;
        const box = dialogRef.current.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) onCloseRef.current();
      }}
    >
      {children}
    </dialog>
  );
}

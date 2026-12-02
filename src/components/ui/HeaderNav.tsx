"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";

import { KeyHint } from "./KeyHint";

export type AppView = "workshop" | "hangar";

interface HeaderNavProps {
  readonly view: AppView;
  readonly signedIn: boolean;
  /** La ventana «Entra en tu hangar» está abierta: «Entrar» se marca como en la maqueta. */
  readonly authOpen: boolean;
  /** Correo de la sesión, para el nombre accesible de «Salir». */
  readonly email: string | null;
  readonly onView: (view: AppView) => void;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
}

/**
 * Navegación de la cabecera (maqueta 05): Taller, Hangar (atajo G) y Entrar
 * o Salir. En móvil se pliega en el menú ☰, junto al botón de sonido.
 */
export function HeaderNav({ view, signedIn, authOpen, email, onView, onSignIn, onSignOut }: HeaderNavProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Un toque fuera del menú lo cierra (en captura: el lienzo detiene los eventos de puntero).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const choose = (action: () => void) => {
    // En móvil la opción desaparece al plegar el menú: el foco pasa antes al botón ☰, que es
    // adonde vuelve después (por ejemplo, al cerrar la ventana de entrada).
    const toggle = toggleRef.current;
    if (open && toggle && toggle.getClientRects().length > 0) toggle.focus();
    setOpen(false);
    action();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
      toggleRef.current?.focus();
    }
  };

  return (
    <div className="hud-navwrap" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={toggleRef}
        type="button"
        className="hud-glass hud-menu"
        aria-label="Menú"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <nav id={menuId} className={`hud-glass hud-nav${open ? " is-open" : ""}`} aria-label="Secciones">
        <button
          type="button"
          aria-current={view === "workshop" ? "page" : undefined}
          onClick={() => choose(() => onView("workshop"))}
        >
          Taller
        </button>
        <button
          type="button"
          aria-current={view === "hangar" ? "page" : undefined}
          aria-keyshortcuts={SHORTCUT_KEYS.hangar}
          onClick={() => choose(() => onView("hangar"))}
        >
          Hangar <KeyHint>{SHORTCUT_KEYS.hangar}</KeyHint>
        </button>
        {signedIn ? (
          <button
            type="button"
            aria-label={email ? `Salir (${email})` : "Salir"}
            title={email ?? undefined}
            onClick={() => choose(onSignOut)}
          >
            Salir
          </button>
        ) : (
          <button type="button" className={authOpen ? "is-active" : undefined} onClick={() => choose(onSignIn)}>
            Entrar
          </button>
        )}
      </nav>
    </div>
  );
}

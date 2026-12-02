"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { validateCredentials, type AuthMode, type CredentialErrors, type Credentials } from "@/lib/garage/auth";
import type { GarageUser, Outcome } from "@/lib/garage/backend";

import { CloseIcon } from "./CloseIcon";
import { Modal } from "./Modal";

const TABS: readonly { readonly mode: AuthMode; readonly label: string; readonly submit: string; readonly busy: string }[] =
  [
    { mode: "sign-in", label: "Entrar", submit: "Entrar", busy: "Entrando…" },
    { mode: "sign-up", label: "Crear cuenta", submit: "Crear cuenta", busy: "Creando la cuenta…" },
  ];

interface AuthDialogProps {
  /** `false` si Supabase no está configurado: se muestra el aviso en lugar del formulario. */
  readonly available: boolean;
  /** Motivo de la apertura: al pulsar Guardar sin sesión se explica por qué hay que entrar. */
  readonly reason: "menu" | "save";
  readonly onAuthenticate: (mode: AuthMode, credentials: Credentials) => Promise<Outcome<GarageUser>>;
  readonly onSuccess: (user: GarageUser, mode: AuthMode) => void;
  readonly onClose: () => void;
}

/** Ventana «Entra en tu hangar» (maqueta 05, vista «Login») o el aviso de hangar no disponible. */
export function AuthDialog({ available, reason, onAuthenticate, onSuccess, onClose }: AuthDialogProps) {
  return available ? (
    <AuthForm reason={reason} onAuthenticate={onAuthenticate} onSuccess={onSuccess} onClose={onClose} />
  ) : (
    <UnavailableNotice onClose={onClose} />
  );
}

function UnavailableNotice({ onClose }: { readonly onClose: () => void }) {
  const titleId = useId();
  const textId = useId();
  const okRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      labelledBy={titleId}
      describedBy={textId}
      onClose={onClose}
      initialFocus={okRef}
      className="hud-auth"
      testId="garage-unavailable"
    >
      <button type="button" className="hud-modal-close" aria-label="Cerrar" onClick={onClose}>
        <CloseIcon />
      </button>
      <h2 id={titleId}>Hangar no disponible</h2>
      <p id={textId} role="alert">
        El hangar no está disponible en este momento, así que no se puede entrar ni guardar. Puedes seguir usando todo
        lo demás: vehículos, acabados, colores y transformaciones.
      </p>
      <button ref={okRef} type="button" className="hud-btn-primary" onClick={onClose}>
        Entendido
      </button>
    </Modal>
  );
}

interface AuthFormProps {
  readonly reason: "menu" | "save";
  readonly onAuthenticate: AuthDialogProps["onAuthenticate"];
  readonly onSuccess: AuthDialogProps["onSuccess"];
  readonly onClose: () => void;
}

function AuthForm({ reason, onAuthenticate, onSuccess, onClose }: AuthFormProps) {
  const titleId = useId();
  const textId = useId();
  const panelId = useId();
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();
  const tabIds = { "sign-in": useId(), "sign-up": useId() } as const;
  const tabRefs = useRef(new Map<AuthMode, HTMLButtonElement>());
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<CredentialErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tab = TABS.find((candidate) => candidate.mode === mode) ?? TABS[0];

  const selectMode = (next: AuthMode, focus: boolean) => {
    setMode(next);
    setErrors({});
    setMessage(null);
    if (focus) tabRefs.current.get(next)?.focus();
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((candidate) => candidate.mode === mode);
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    const target = next === null ? undefined : TABS[next];
    if (!target) return;
    event.preventDefault();
    selectMode(target.mode, true);
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const credentials = { email, password };
    const found = validateCredentials(credentials, mode);
    setErrors(found);
    setMessage(null);
    if (found.email) {
      emailRef.current?.focus();
      return;
    }
    if (found.password) {
      passwordRef.current?.focus();
      return;
    }
    setBusy(true);
    const result = await onAuthenticate(mode, credentials);
    setBusy(false);
    if (result.ok) onSuccess(result.value, mode);
    else setMessage(result.message);
  };

  return (
    <Modal labelledBy={titleId} describedBy={textId} onClose={onClose} initialFocus={emailRef} className="hud-auth" testId="auth-dialog">
      <button type="button" className="hud-modal-close" aria-label="Cerrar" onClick={onClose}>
        <CloseIcon />
      </button>
      <h2 id={titleId}>Entra en tu hangar</h2>
      <p id={textId}>
        {reason === "save"
          ? "Para guardar este vehículo, entra o crea una cuenta. Guarda hasta 20 vehículos con su acabado y sus colores."
          : "Guarda hasta 20 vehículos con su acabado y sus colores."}
      </p>
      <div className="hud-tabs" role="tablist" aria-label="Tipo de acceso" onKeyDown={onTabKeyDown}>
        {TABS.map((candidate) => {
          const selected = candidate.mode === mode;
          return (
            <button
              key={candidate.mode}
              ref={(element) => {
                if (element) tabRefs.current.set(candidate.mode, element);
                else tabRefs.current.delete(candidate.mode);
              }}
              id={tabIds[candidate.mode]}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectMode(candidate.mode, false)}
            >
              {candidate.label}
            </button>
          );
        })}
      </div>
      <form
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabIds[mode]}
        className="hud-auth-form"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <div className="hud-field">
          <label htmlFor={emailId}>Correo electrónico</label>
          <input
            ref={emailRef}
            id={emailId}
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            value={email}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? emailErrorId : undefined}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
          {errors.email ? (
            <p id={emailErrorId} className="hud-field-error">
              {errors.email}
            </p>
          ) : null}
        </div>
        <div className="hud-field">
          <label htmlFor={passwordId}>Contraseña</label>
          <input
            ref={passwordRef}
            id={passwordId}
            type="password"
            name="password"
            autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
            value={password}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? passwordErrorId : undefined}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
          {errors.password ? (
            <p id={passwordErrorId} className="hud-field-error">
              {errors.password}
            </p>
          ) : null}
        </div>
        {message ? (
          <p className="hud-form-error" role="alert">
            {message}
          </p>
        ) : null}
        <button type="submit" className="hud-btn-primary" aria-disabled={busy || undefined}>
          {busy ? tab?.busy : tab?.submit}
        </button>
        <p className="hud-note">
          Sin cuenta puedes jugar con todo. La cuenta solo hace falta para guardar en el garaje (hasta 20 vehículos).
        </p>
      </form>
    </Modal>
  );
}

"use client";

import { SHORTCUT_KEYS } from "@/lib/ui/shortcuts";

import { KeyHint } from "./KeyHint";

interface SoundToggleProps {
  readonly enabled: boolean;
  readonly onToggle: () => void;
}

function SpeakerIcon({ enabled }: { readonly enabled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {enabled ? (
        <path
          d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ) : (
        <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** Botón «Sonido» (desactivado por defecto) con su atajo M. */
export function SoundToggle({ enabled, onToggle }: SoundToggleProps) {
  return (
    <button
      type="button"
      className="hud-glass hud-chip hud-sound"
      aria-pressed={enabled}
      aria-keyshortcuts={SHORTCUT_KEYS.sound}
      onClick={onToggle}
    >
      <SpeakerIcon enabled={enabled} />
      <span className="hud-sound-label">Sonido</span>
      <KeyHint>{SHORTCUT_KEYS.sound}</KeyHint>
    </button>
  );
}

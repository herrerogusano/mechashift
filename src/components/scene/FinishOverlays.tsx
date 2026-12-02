"use client";

import { useEffect, useRef } from "react";

import type { FinishOverlays as FinishOverlaysSpec } from "@/lib/finishes/types";
import { isMoving, type TransformState } from "@/lib/transform/state";

import type { TransformController } from "./transform-controller";

interface OverlayProps {
  readonly overlays: FinishOverlaysSpec;
  readonly state: TransformState;
  readonly reducedMotion: boolean;
}

/** Capa detrás del lienzo: líneas de velocidad que giran mientras las piezas se mueven. */
export function FinishBackOverlay({ overlays, state, reducedMotion }: OverlayProps) {
  if (!overlays.speedLines) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="speed-lines"
      className={`finish-speed-lines pointer-events-none absolute inset-0 ${isMoving(state) ? "is-active" : ""} ${
        reducedMotion ? "is-still" : ""
      }`}
      style={{ background: overlays.speedLines }}
    />
  );
}

interface FrontOverlayProps {
  readonly overlays: FinishOverlaysSpec;
  readonly controller: TransformController;
  readonly reducedMotion: boolean;
}

/** Capa delante del lienzo: trama fija y rótulo que salta al encajar o al aterrizar. */
export function FinishFrontOverlay({ overlays, controller, reducedMotion }: FrontOverlayProps) {
  const burstRef = useRef<HTMLDivElement>(null);
  const burst = overlays.burst;

  useEffect(() => {
    if (!burst || reducedMotion) return;
    return controller.on({
      complete(target) {
        const element = burstRef.current;
        if (!element) return;
        element.textContent = target === 1 ? burst.lock : burst.land;
        // Reinicia la animación aunque ya se estuviera mostrando.
        element.classList.remove("is-popping");
        void element.offsetWidth;
        element.classList.add("is-popping");
      },
    });
  }, [burst, controller, reducedMotion]);

  return (
    <>
      {overlays.front ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: overlays.front.background, mixBlendMode: overlays.front.blendMode }}
        />
      ) : null}
      {burst ? (
        <div
          ref={burstRef}
          aria-hidden="true"
          data-testid="finish-burst"
          className="finish-burst pointer-events-none absolute"
          style={{ color: burst.color, WebkitTextStroke: `4px ${burst.outline}`, textShadow: `6px 6px 0 ${burst.outline}` }}
        />
      ) : null}
    </>
  );
}

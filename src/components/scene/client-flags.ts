"use client";

import { useSyncExternalStore } from "react";

import { isWebGL2Available } from "@/lib/webgl";

const noopSubscribe = () => () => {};
const serverNull = (): null => null;
const serverFalse = (): boolean => false;

let cachedWebGLSupport: boolean | undefined;

function getWebGLSupport(): boolean {
  if (cachedWebGLSupport === undefined) {
    cachedWebGLSupport = isWebGL2Available(() => document.createElement("canvas"));
  }
  return cachedWebGLSupport;
}

/** `true`/`false` en el cliente; `null` en el servidor (todavía no se sabe). */
export function useWebGLSupport(): boolean | null {
  return useSyncExternalStore(noopSubscribe, getWebGLSupport, serverNull);
}

/** Parámetro de diagnóstico: `?debug=1`. */
export const DEBUG_PARAM = "debug";

function getDebugFlag(): boolean {
  return new URLSearchParams(window.location.search).get(DEBUG_PARAM) === "1";
}

export function useDebugFlag(): boolean {
  return useSyncExternalStore(noopSubscribe, getDebugFlag, serverFalse);
}

/** Parámetro del acabado inicial: `?finish=<id>`. */
export const FINISH_PARAM = "finish";

function getFinishParam(): string | null {
  return new URLSearchParams(window.location.search).get(FINISH_PARAM);
}

/** Valor crudo de `?finish=` (`null` si falta o en el servidor). */
export function useFinishParam(): string | null {
  return useSyncExternalStore(noopSubscribe, getFinishParam, serverNull);
}

/** Parámetro del vehículo inicial: `?vehicle=<id>`. */
export const VEHICLE_PARAM = "vehicle";

function getVehicleParam(): string | null {
  return new URLSearchParams(window.location.search).get(VEHICLE_PARAM);
}

/** Valor crudo de `?vehicle=` (`null` si falta o en el servidor). */
export function useVehicleParam(): string | null {
  return useSyncExternalStore(noopSubscribe, getVehicleParam, serverNull);
}

/** Diagnóstico: `?debug=1&quality=low|high` fuerza el nivel de calidad de los efectos. */
export const QUALITY_PARAM = "quality";

function getQualityParam(): "low" | "high" | null {
  const value = new URLSearchParams(window.location.search).get(QUALITY_PARAM);
  return value === "low" || value === "high" ? value : null;
}

/** Nivel de calidad pedido en la URL (`null` si falta, no es válido o en el servidor). */
export function useQualityParam(): "low" | "high" | null {
  return useSyncExternalStore(noopSubscribe, getQualityParam, serverNull);
}

/** Diagnóstico: `?debug=1&lens=0` quita la lente de móvil (para comparar la proporción de la imagen). */
export const LENS_PARAM = "lens";

function getLensDisabled(): boolean {
  return new URLSearchParams(window.location.search).get(LENS_PARAM) === "0";
}

/** `true` si la URL pide quitar la lente (`lens=0`); solo cuenta en diagnóstico. */
export function useLensDisabledParam(): boolean {
  return useSyncExternalStore(noopSubscribe, getLensDisabled, serverFalse);
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotion, serverFalse);
}

/**
 * Pantalla compacta: teléfono en vertical (hasta 720 px de ancho) o en
 * horizontal (hasta 500 px de alto). Es la misma condición que la de los
 * estilos de móvil de `globals.css`.
 */
export const COMPACT_LAYOUT_QUERY = "(max-width: 720px), (max-height: 500px)";

function subscribeCompactLayout(onChange: () => void): () => void {
  const query = window.matchMedia(COMPACT_LAYOUT_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getCompactLayout(): boolean {
  return window.matchMedia(COMPACT_LAYOUT_QUERY).matches;
}

/**
 * `true` con la barra compacta de móvil, `false` con el dock de escritorio y
 * `null` en el servidor (todavía no se sabe: no se dibuja ninguno de los dos,
 * para no mostrar el que no toca durante un instante).
 */
export function useCompactLayout(): boolean | null {
  return useSyncExternalStore(subscribeCompactLayout, getCompactLayout, serverNull);
}

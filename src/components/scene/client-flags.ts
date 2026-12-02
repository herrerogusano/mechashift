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

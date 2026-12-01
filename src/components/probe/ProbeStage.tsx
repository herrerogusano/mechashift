"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useState, useSyncExternalStore } from "react";

import { isWebGL2Available, type WebGLStatus } from "@/lib/probe/webgl";

import { ProbeScene } from "./ProbeScene";

const noopSubscribe = () => () => {};

let cachedWebGLSupport: boolean | undefined;

function getWebGLSupport(): boolean | null {
  if (cachedWebGLSupport === undefined) {
    cachedWebGLSupport = isWebGL2Available(() => document.createElement("canvas"));
  }
  return cachedWebGLSupport;
}

/** En el servidor no se sabe todavía si hay WebGL. */
function getServerWebGLSupport(): boolean | null {
  return null;
}

/**
 * Contenedor de la escena de la sonda. Expone `data-webgl`:
 * - `pending` mientras se comprueba el soporte o no se ha dibujado nada;
 * - `ready` cuando el contexto WebGL existe y hay al menos un fotograma;
 * - `unsupported` si el navegador no ofrece WebGL 2 (con un mensaje visible).
 *
 * El lienzo usa `preserveDrawingBuffer: true` para que las pruebas E2E puedan
 * leer sus píxeles en cualquier momento (`drawImage` sobre un lienzo 2D) sin
 * depender del instante del fotograma. Es aceptable en la sonda; la escena
 * definitiva decidirá si lo mantiene solo en diagnóstico.
 */
export function ProbeStage() {
  const webglSupport = useSyncExternalStore(
    noopSubscribe,
    getWebGLSupport,
    getServerWebGLSupport,
  );
  const [hasRendered, setHasRendered] = useState(false);
  const handleFirstFrame = useCallback(() => setHasRendered(true), []);

  let status: WebGLStatus = "pending";
  if (webglSupport === false) {
    status = "unsupported";
  } else if (webglSupport === true && hasRendered) {
    status = "ready";
  }

  return (
    <div
      data-testid="scene"
      data-webgl={status}
      className="fixed inset-0 h-dvh w-full touch-none"
    >
      {webglSupport === true ? (
        <Canvas
          shadows="percentage"
          dpr={[1, 2]}
          camera={{ position: [3.4, 2.6, 4.8], fov: 42 }}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          onCreated={({ camera }) => camera.lookAt(0, 0.9, 0)}
          aria-label="Escena 3D de prueba: un poliedro low-poly que gira sobre un suelo"
          role="img"
        >
          <ProbeScene onFirstFrame={handleFirstFrame} />
        </Canvas>
      ) : null}

      {webglSupport === false ? (
        <div className="flex h-full items-center justify-center p-6">
          <p role="alert" className="max-w-md rounded-xl bg-neutral-900/90 p-5 text-center text-base text-neutral-100">
            Tu navegador no admite WebGL 2, necesario para mostrar la escena 3D.
            Prueba con un navegador actualizado o activa la aceleración gráfica.
          </p>
        </div>
      ) : null}
    </div>
  );
}

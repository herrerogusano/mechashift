"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh } from "three";

import { probeRotationAt } from "@/lib/probe/rotation";

/**
 * Número de llamadas al bucle de render tras las que se considera que ya se ha
 * dibujado al menos un fotograma: `useFrame` se ejecuta antes de cada render,
 * así que en la segunda llamada el primer fotograma ya está en el lienzo.
 */
const FRAMES_BEFORE_READY = 2;

interface ProbeSceneProps {
  /** Se llama una sola vez, cuando el primer fotograma ya se ha renderizado. */
  readonly onFirstFrame: () => void;
}

/**
 * Escena mínima de la sonda: un poliedro low-poly que gira, iluminado por una
 * luz direccional que proyecta su sombra sobre el suelo.
 */
export function ProbeScene({ onFirstFrame }: ProbeSceneProps) {
  const gemRef = useRef<Mesh>(null);
  const frameCount = useRef(0);

  useFrame(({ clock }) => {
    const gem = gemRef.current;
    if (gem) {
      const rotation = probeRotationAt(clock.elapsedTime);
      gem.rotation.set(rotation.x, rotation.y, 0);
    }
    if (frameCount.current < FRAMES_BEFORE_READY) {
      frameCount.current += 1;
      if (frameCount.current === FRAMES_BEFORE_READY) {
        onFirstFrame();
      }
    }
  });

  return (
    <>
      <color attach="background" args={["#10141c"]} />
      <hemisphereLight args={["#c9d6ff", "#1a1410", 0.55]} />
      <directionalLight
        castShadow
        position={[4, 7, 3]}
        intensity={2.4}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={20}
        shadow-bias={-0.0005}
      />

      <mesh ref={gemRef} position={[0, 1.3, 0]} castShadow receiveShadow>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#ff7a1a" roughness={0.55} metalness={0.1} flatShading />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[6, 48]} />
        <meshStandardMaterial color="#3a4152" roughness={0.9} metalness={0} />
      </mesh>
    </>
  );
}

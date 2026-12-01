"use client";

import type { LightSpec } from "@/lib/finishes/types";

/** Luces de un acabado, tal como las declara su lista de datos. */
export function FinishLights({ lights }: { readonly lights: readonly LightSpec[] }) {
  return (
    <>
      {lights.map((light, index) => {
        if (light.kind === "hemisphere") {
          return <hemisphereLight key={index} args={[light.skyColor, light.groundColor, light.intensity]} />;
        }
        const shadow = light.shadow;
        return (
          <directionalLight
            key={index}
            color={light.color}
            intensity={light.intensity}
            position={light.position}
            castShadow={Boolean(shadow)}
            {...(shadow
              ? {
                  "shadow-mapSize": [shadow.mapSize, shadow.mapSize],
                  "shadow-camera-left": shadow.camera.left,
                  "shadow-camera-right": shadow.camera.right,
                  "shadow-camera-top": shadow.camera.top,
                  "shadow-camera-bottom": shadow.camera.bottom,
                  "shadow-camera-near": shadow.camera.near,
                  "shadow-camera-far": shadow.camera.far,
                  "shadow-bias": shadow.bias,
                  "shadow-normalBias": shadow.normalBias,
                  "shadow-radius": shadow.radius,
                }
              : {})}
          />
        );
      })}
    </>
  );
}

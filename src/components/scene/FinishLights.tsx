"use client";

import type { LightSpec, ShadowSpec } from "@/lib/finishes/types";
import { QUALITY_SETTINGS, type QualityLevel } from "@/lib/scene/quality";

/** Propiedades de sombra de una luz para React Three Fiber. */
function shadowProps(shadow: ShadowSpec | undefined, quality: QualityLevel): Record<string, unknown> {
  if (!shadow) return { castShadow: false };
  const mapSize = Math.min(shadow.mapSize, QUALITY_SETTINGS[quality].maxShadowMapSize);
  const camera = shadow.camera;
  return {
    castShadow: true,
    "shadow-mapSize": [mapSize, mapSize],
    "shadow-bias": shadow.bias,
    ...(shadow.normalBias !== undefined ? { "shadow-normalBias": shadow.normalBias } : {}),
    ...(shadow.radius !== undefined ? { "shadow-radius": shadow.radius } : {}),
    ...(camera
      ? {
          "shadow-camera-left": camera.left,
          "shadow-camera-right": camera.right,
          "shadow-camera-top": camera.top,
          "shadow-camera-bottom": camera.bottom,
          ...(camera.near !== undefined ? { "shadow-camera-near": camera.near } : {}),
          ...(camera.far !== undefined ? { "shadow-camera-far": camera.far } : {}),
        }
      : {}),
  };
}

interface FinishLightsProps {
  /** Identifica el acabado: al cambiar, las luces se montan de nuevo (y se liberan sus mapas de sombra). */
  readonly finishId: string;
  readonly lights: readonly LightSpec[];
  readonly quality: QualityLevel;
}

/** Luces de un acabado, tal como las declara su lista de datos. */
export function FinishLights({ finishId, lights, quality }: FinishLightsProps) {
  return (
    <>
      {lights.map((light, index) => {
        const key = `${finishId}-${index}`;
        switch (light.kind) {
          case "ambient":
            return <ambientLight key={key} color={light.color} intensity={light.intensity} />;
          case "hemisphere":
            return <hemisphereLight key={key} args={[light.skyColor, light.groundColor, light.intensity]} />;
          case "directional":
            return (
              <directionalLight
                key={key}
                color={light.color}
                intensity={light.intensity}
                position={light.position}
                {...shadowProps(light.shadow, quality)}
              />
            );
          case "spot":
            return (
              <spotLight
                key={key}
                color={light.color}
                intensity={light.intensity}
                distance={light.distance}
                angle={light.angle}
                penumbra={light.penumbra}
                decay={light.decay}
                position={light.position}
                {...shadowProps(light.shadow, quality)}
              />
            );
          case "point":
            return (
              <pointLight
                key={key}
                color={light.color}
                intensity={light.intensity}
                distance={light.distance}
                decay={light.decay}
                position={light.position}
              />
            );
        }
      })}
    </>
  );
}

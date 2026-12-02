/**
 * Acabado «Cel-shading de cómic», trasladado de
 * `docs/design/estilos/03-cel-shading-comic.html`: sombreado en tres tonos,
 * contorno de tinta, trama de puntos, líneas de velocidad y rótulos al encajar.
 */

import {
  CircleGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshToonMaterial,
  NearestFilter,
  NoToneMapping,
  Points,
  RedFormat,
  ShadowMaterial,
  ShaderMaterial,
  type Material,
  type Object3D,
  type Scene,
} from "three";
import { OutlineEffect } from "three/addons/effects/OutlineEffect.js";

import { backInOut } from "@/lib/easing";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, DEFAULT_SPARK_SPEED, DEFAULT_SWEEP, DETAIL_MESH_FLAG, FLOOR_ROTATION_X } from "./shared";
import type { Finish, FinishEnvironment, FinishRenderContext, RenderPipeline } from "./types";

/** Tonos del sombreado (rampa de tres escalones). */
export const TOON_STEPS = [70, 150, 255] as const;

/** Rampa de sombreado en tres tonos, sin interpolar entre ellos. */
export function createToonGradient(): DataTexture {
  const texture = new DataTexture(new Uint8Array(TOON_STEPS), TOON_STEPS.length, 1, RedFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Parámetros del contorno de tinta (`OutlineEffect`). */
export const OUTLINE = { defaultThickness: 0.0045, defaultColor: [0.08, 0.07, 0.12], defaultAlpha: 1 } as const;

/** Oculta el contorno de un material (suelo de sombra y partículas). */
function hideOutline(material: Material): void {
  material.userData.outlineParameters = { visible: false };
}

function createEnvironment(): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-comic";
  const gradient = resources.track(createToonGradient());

  const groundMaterial = resources.track(new ShadowMaterial({ color: "#14121f", opacity: 0.32 }));
  hideOutline(groundMaterial);
  const ground = new Mesh(resources.track(new CircleGeometry(30, 64)), groundMaterial);
  ground.rotation.x = FLOOR_ROTATION_X;
  ground.receiveShadow = true;
  root.add(ground);

  // Círculo de suelo con contorno
  const pad = new Mesh(
    resources.track(new CircleGeometry(3.6, 48)),
    resources.track(new MeshToonMaterial({ color: "#ffffff", gradientMap: gradient })),
  );
  pad.rotation.x = FLOOR_ROTATION_X;
  pad.position.y = -0.01;
  pad.receiveShadow = true;
  // Con calidad baja, la peana no lleva contorno.
  pad.userData[DETAIL_MESH_FLAG] = true;
  root.add(pad);

  return {
    object: root,
    fog: null,
    background: null,
    dispose: () => resources.dispose(),
  };
}

function isOutlineMaterial(material: Material): material is ShaderMaterial {
  return material instanceof ShaderMaterial && "outlineThickness" in material.uniforms;
}

function collectOutlineMaterials(scene: Scene, into: Set<Material>): void {
  scene.traverse((object: Object3D) => {
    if (object instanceof Mesh) {
      const list: Material[] = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) if (isOutlineMaterial(material)) into.add(material);
    }
  });
}

/**
 * Contorno con calidad baja: más fino y solo en las mallas principales de cada
 * pieza (sin los detalles decorativos ni la peana). Reduce las llamadas de
 * dibujo y los fragmentos de la pasada del contorno sin perder la silueta de
 * tinta, que es lo que define el acabado.
 */
export const OUTLINE_LOW_THICKNESS = 0.003;

/** Oculta las mallas de detalle mientras se dibuja el contorno; devuelve las ocultas. */
function hideDetailMeshes(scene: Scene): Object3D[] {
  const hidden: Object3D[] = [];
  scene.traverse((object) => {
    if (object.visible && object.userData[DETAIL_MESH_FLAG] === true) {
      object.visible = false;
      hidden.push(object);
    }
  });
  return hidden;
}

/**
 * Contorno de tinta con `OutlineEffect`. `autoClear = true` es obligatorio:
 * `OutlineEffect` lee `this.autoClear` sin inicializarlo y, sin él, el lienzo
 * no se borra entre fotogramas (el robot no llega a verse montado).
 *
 * Con calidad baja, el contorno es más fino (`OUTLINE_LOW_THICKNESS`) y no se
 * dibuja en las mallas marcadas como detalle (`DETAIL_MESH_FLAG`).
 */
export function createComicPipeline({ renderer, scene, camera, quality }: FinishRenderContext): RenderPipeline {
  const effect = new OutlineEffect(renderer, {
    defaultThickness: quality === "low" ? OUTLINE_LOW_THICKNESS : OUTLINE.defaultThickness,
    defaultColor: [...OUTLINE.defaultColor],
    defaultAlpha: OUTLINE.defaultAlpha,
  });
  effect.autoClear = true;
  // `OutlineEffect` no libera sus materiales de contorno: se recogen mientras
  // están puestos (al final del render del contorno) para liberarlos después.
  const outlineMaterials = new Set<Material>();
  const previousAfterRender = scene.onAfterRender;
  scene.onAfterRender = (...args) => {
    previousAfterRender.apply(scene, args);
    collectOutlineMaterials(scene, outlineMaterials);
  };
  return {
    render() {
      scene.traverse((object) => {
        if (object instanceof Points) {
          const list: Material[] = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of list) hideOutline(material);
        }
      });
      if (quality === "high") {
        effect.render(scene, camera);
        return;
      }
      // Lo mismo que `effect.render`, pero sin las mallas de detalle en la pasada del contorno.
      const previousAutoClear = renderer.autoClear;
      renderer.autoClear = effect.autoClear;
      renderer.render(scene, camera);
      renderer.autoClear = previousAutoClear;
      const hidden = hideDetailMeshes(scene);
      effect.renderOutline(scene, camera);
      for (const object of hidden) object.visible = true;
    },
    setSize() {},
    dispose() {
      scene.onAfterRender = previousAfterRender;
      for (const material of outlineMaterials) material.dispose();
      outlineMaterials.clear();
    },
  };
}

export const COMIC: Finish = {
  id: "comic",
  name: "Cel-shading de cómic",
  shortName: "Cómic",
  defaultColors: { body: "#FFD23F", details: "#3A3F73", accent: "#FF3B5C", lights: "#41E2FF" },
  fixedSlotColors: { tire: "#1d1b2e", glass: "#5fb8ff" },
  zoneEffects: {
    body: "Tinta plana de la carrocería, con sus tres tonos de sombra.",
    details: "Tinta plana de los detalles.",
    accent: "Tinta plana del acento.",
    lights: "Faros, pilotos y ojos (con su brillo).",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, (resources) => {
      // Una rampa por juego de materiales, compartida por las siete ranuras.
      const gradient = resources.track(createToonGradient());
      return (slot, color) => {
        if (slot === "glow" || slot === "eyes") {
          return tintGlow(new MeshToonMaterial({ color, emissive: color, emissiveIntensity: 1, gradientMap: gradient }));
        }
        return tintBase(new MeshToonMaterial({ color, gradientMap: gradient }));
      };
    });
  },
  geometry: { bevel: 0.08, bevelSegments: 1, rounded: false, cylinderSegments: 16 },
  // Rebote exagerado: `back.inOut(2.6)` de GSAP.
  easing: backInOut(2.6),
  renderer: { toneMapping: NoToneMapping, exposure: 1, transparent: true },
  camera: { fov: 30, sweep: DEFAULT_SWEEP },
  background:
    "radial-gradient(circle at 1px 1px, rgba(20,18,31,.16) 1.6px, transparent 2px) 0 0 / 14px 14px, linear-gradient(180deg, #fff4c2 0%, #ffd3a8 100%)",
  lights: [
    { kind: "ambient", color: "#ffffff", intensity: 1.1 },
    {
      kind: "directional",
      color: "#ffffff",
      intensity: 2.4,
      position: [5, 10, 7],
      shadow: { mapSize: 2048, camera: { left: -7, right: 7, top: 7, bottom: -7 }, bias: -0.0006 },
    },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 1.2,
    sparks: { color: "#ffd23f", size: 0.14, speed: DEFAULT_SPARK_SPEED, blending: "normal" },
    eyeLight: DEFAULT_EYE_LIGHT,
    createPipeline: createComicPipeline,
  },
  overlays: {
    speedLines:
      "repeating-conic-gradient(from 0deg at 50% 52%, rgba(20,18,31,0) 0deg 4deg, rgba(20,18,31,.10) 4deg 5deg)",
    burst: { lock: "¡CLAC!", land: "¡BRRUM!", color: "#ffd23f", outline: "#14121f" },
  },
  // Cómic: sin piezas extra (ya se distingue por la tinta), como la referencia.
  kits: { car: [], bike: [], truck: [], jet: [] },
  ui: { accent: "#FFD23F", swatch: "#FF3B5C" },
};

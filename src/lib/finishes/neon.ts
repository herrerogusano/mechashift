/**
 * Acabado «Neón sci-fi», trasladado de `docs/design/estilos/04-neon-sci-fi.html`:
 * chapa negra con aristas de luz, resplandor, rejilla infinita, anillo de
 * escaneo y estela al moverse.
 */

import {
  ACESFilmicToneMapping,
  Color,
  DoubleSide,
  FogExp2,
  GridHelper,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import { AfterimagePass } from "three/addons/postprocessing/AfterimagePass.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import { expoInOut } from "@/lib/easing";
import { QUALITY_SETTINGS } from "@/lib/scene/quality";
import { isMoving } from "@/lib/transform/state";

import { buildMaterialSet, ResourceTracker, tintBase, tintGlow } from "./resources";
import { DEFAULT_EYE_LIGHT, DEFAULT_SPARK_SPEED, FLOOR_ROTATION_X } from "./shared";
import type { Finish, FinishEnvironment, FinishRenderContext, RenderPipeline } from "./types";

const BACKGROUND = "#03050c";
/** Altura que recorre el anillo de escaneo durante la transformación. */
const SCAN_TRAVEL = 4.6;

/*
 * Neón sin mareo (tarea 06b). Medido en la ida con el criterio de destello de WCAG 2.3.1
 * (`tests/e2e/neon-parpadeo.spec.ts`: una captura de la página entera por fotograma dibujado,
 * con el reloj de la página detenido y avanzado por la prueba). Con los valores de la
 * referencia: 2 cambios grandes por segundo en la pantalla completa, 4 en la peor de nueve
 * zonas y saltos de una zona de 0,36 (escritorio) y 0,35 (móvil) entre dos fotogramas, casi
 * todo entre 0,5 y 1,5 s, cuando la cámara épica gira deprisa:
 * - la estela (`AfterimagePass` a 0,8 por fotograma) dejaba decenas de copias de las piezas, del
 *   anillo y de los brillos del suelo;
 * - el suelo, muy pulido, reflejaba las dos luces puntuales en manchas enormes que barrían la
 *   pantalla al pasar la cámara a ras de suelo;
 * - un destello de un solo fotograma hacia 1,17 s (móvil, arriba a la izquierda), que se fue al
 *   cambiar a la vez el resplandor y la rugosidad de la chapa y los cristales (ver abajo);
 * - la rejilla se desplazaba en otra dirección que el giro de la cámara (dos flujos a la vez) y
 *   el anillo del suelo pulsaba;
 * - el destello blanco al encajar, sobre una escena casi negra, era el mayor salto de brillo.
 * Quitar solo la estela no bastaba: los halos del resplandor de las aristas que cruzan el centro
 * de la pantalla durante la cámara lenta (el pecho del robot) subían y bajaban de un fotograma a
 * otro, sobre todo en móvil, donde el resplandor se calcula a media resolución (de 4 a 6 cambios
 * por segundo en la zona central según el ángulo de partida de la cámara). Un resplandor más
 * suave y más ancho (intensidad 0,4, radio 0,8) lo deja en 2 o 3 según el ángulo de partida
 * (3 en el CI, en móvil). Se conserva el carácter (aristas de luz, resplandor, rejilla, anillos y una estela
 * corta) y se calma lo que se mueve o parpadea a la vez que la cámara.
 */

/**
 * Rugosidad de la chapa y de los cristales (referencia: 0,35 y 0,1). Se subió a la
 * vez que se cambiaba el resplandor, al quitar el destello de un fotograma hacia
 * 1,17 s. La medida no atribuye ese destello a la rugosidad: con el resplandor
 * nuevo, volver a la rugosidad de la referencia no lo reproduce (06b-r2). Se
 * mantiene porque deja la chapa menos espejada sin empeorar la medida.
 */
export const PANEL_ROUGHNESS = 0.6;
export const GLASS_ROUGHNESS = 0.45;

/** Anillo de escaneo: brillo (multiplicador del color, referencia 3) y opacidad (referencia 0,9). */
const SCAN_BOOST = 1.6;
const SCAN_OPACITY = 0.6;

/** Rugosidad del suelo: lo bastante pulido para reflejar las luces sin manchas que barran la pantalla (referencia: 0,25). */
export const FLOOR_ROUGHNESS = 0.55;
/** Desplazamiento de la rejilla en reposo, en unidades por segundo (el de la referencia). */
export const GRID_SPEED = 0.6;
/** Pulso del anillo del suelo en reposo: opacidad media, amplitud y velocidad (rad/s; 0,48 ciclos por segundo). */
const RING_OPACITY = 0.6;
const RING_PULSE = 0.3;
const RING_PULSE_SPEED = 3;
/** Ritmo (por segundo) con el que la rejilla y el pulso del anillo se paran al transformar y vuelven en reposo. */
export const AMBIENT_EASE_PER_SECOND = 4;

/** Altura del anillo de escaneo para un progreso. */
export function scanHeight(progress: number): number {
  return 0.1 + ((progress * SCAN_TRAVEL) % SCAN_TRAVEL);
}

/**
 * Nivel del movimiento ambiental (desplazamiento de la rejilla y pulso del
 * anillo) tras `dt` segundos: tiende a 0 mientras las piezas se mueven (la
 * cámara épica ya mueve toda la imagen) y a 1 en reposo; con movimiento
 * reducido es 0 siempre.
 */
export function ambientLevel(current: number, moving: boolean, reducedMotion: boolean, dt: number): number {
  if (reducedMotion) return 0;
  const target = moving ? 0 : 1;
  return current + (target - current) * Math.min(1, Math.max(0, dt) * AMBIENT_EASE_PER_SECOND);
}

function createEnvironment(): FinishEnvironment {
  const resources = new ResourceTracker();
  const root = new Group();
  root.name = "entorno-neon";

  const floor = new Mesh(
    resources.track(new PlaneGeometry(200, 200)),
    resources.track(new MeshStandardMaterial({ color: "#04060c", roughness: FLOOR_ROUGHNESS, metalness: 0.9 })),
  );
  floor.rotation.x = FLOOR_ROTATION_X;
  floor.receiveShadow = true;
  root.add(floor);

  const grid = new GridHelper(120, 120, "#1a6cff", "#0d2a66");
  resources.track(grid);
  grid.position.y = 0.002;
  const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const material of gridMaterials) {
    material.transparent = true;
    material.opacity = 0.55;
    material.toneMapped = false;
  }
  root.add(grid);

  const ringMaterial = resources.track(
    new MeshBasicMaterial({
      color: new Color("#19f0ff").multiplyScalar(2),
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      side: DoubleSide,
    }),
  );
  const ring = new Mesh(resources.track(new RingGeometry(3.2, 3.26, 128)), ringMaterial);
  ring.rotation.x = FLOOR_ROTATION_X;
  ring.position.y = 0.01;
  root.add(ring);

  // Anillo de escaneo que sube durante la transformación (en móvil cruza la pantalla de lado a lado).
  const scanMaterial = resources.track(
    new MeshBasicMaterial({ color: new Color("#ff3df2").multiplyScalar(SCAN_BOOST), toneMapped: false, transparent: true }),
  );
  const scan = new Mesh(resources.track(new TorusGeometry(1.9, 0.012, 6, 128)), scanMaterial);
  scan.rotation.x = Math.PI / 2;
  root.add(scan);

  let ambient = 1;
  let gridOffset = 0;
  return {
    object: root,
    fog: new FogExp2(BACKGROUND, 0.055),
    background: new Color(BACKGROUND),
    update({ dt, elapsed, progress, state, reducedMotion }) {
      const active = isMoving(state);
      ambient = ambientLevel(ambient, active, reducedMotion, dt);
      gridOffset = (gridOffset + GRID_SPEED * ambient * dt) % 1;
      grid.position.z = gridOffset;
      scan.visible = active;
      scan.position.y = scanHeight(progress);
      scanMaterial.opacity = active ? SCAN_OPACITY : 0;
      ringMaterial.opacity = RING_OPACITY + RING_PULSE * ambient * Math.sin(elapsed * RING_PULSE_SPEED);
    },
    dispose: () => resources.dispose(),
  };
}

/**
 * Intensidad de la estela mientras las piezas se mueven (fracción de la imagen
 * anterior que queda en cada fotograma) y ritmo con el que se acerca a ella. La
 * referencia usa 0,8: con la cámara épica girando, una copia de toda la imagen
 * dura unos 10 fotogramas. Con 0,45, unos 3: la estela sigue a las piezas sin
 * emborronar la pantalla. Sin estela con movimiento reducido.
 */
export const TRAIL_DAMP_ACTIVE = 0.45;
const TRAIL_FOLLOW = 0.1;

/** Destello al encajar del neón: frío y más suave que el blanco del ritmo épico, que sobre el negro era el mayor salto de brillo. */
export const NEON_FLASH = {
  peakOpacity: 0.4,
  background:
    "radial-gradient(circle at 50% 45%, rgba(190,250,255,.55), rgba(255,61,242,.16) 45%, transparent 75%)",
} as const;

/**
 * Resplandor: resolución inicial, intensidad, radio y umbral (referencia: 0,72 y
 * 0,5). Más bajo y más ancho: los halos de las aristas finas parpadeaban de un
 * fotograma a otro al cruzar el centro de la pantalla (ver arriba). Las aristas
 * siguen brillando con su halo.
 */
export const BLOOM = { resolution: 256, strength: 0.4, radius: 0.8, threshold: 0.2 } as const;

function createNeonPipeline({ renderer, scene, camera, quality }: FinishRenderContext): RenderPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(
    new Vector2(BLOOM.resolution, BLOOM.resolution),
    BLOOM.strength,
    BLOOM.radius,
    BLOOM.threshold,
  );
  composer.addPass(bloom);
  const trail = new AfterimagePass(0);
  composer.addPass(trail);
  const output = new OutputPass();
  composer.addPass(output);
  const bloomScale = QUALITY_SETTINGS[quality].bloomResolutionScale;
  return {
    render({ state, reducedMotion }) {
      const target = isMoving(state) && !reducedMotion ? TRAIL_DAMP_ACTIVE : 0;
      trail.damp = reducedMotion ? 0 : trail.damp + (target - trail.damp) * TRAIL_FOLLOW;
      composer.render();
    },
    setSize(width, height) {
      const ratio = renderer.getPixelRatio();
      composer.setPixelRatio(ratio);
      composer.setSize(width, height);
      if (bloomScale < 1) bloom.setSize(width * ratio * bloomScale, height * ratio * bloomScale);
    },
    dispose() {
      for (const pass of [renderPass, bloom, trail, output]) pass.dispose();
      composer.dispose();
    },
  };
}

export const NEON: Finish = {
  id: "neon",
  name: "Neón sci-fi",
  shortName: "Neón",
  // Acento: color de las aristas de luz principales (#19f0ff en la referencia). Las piezas de
  // acento son chapa negra como la carrocería (en la referencia, mismo color que ella).
  defaultColors: { body: "#0B0E16", details: "#07080C", accent: "#19F0FF", lights: "#FF3DF2" },
  fixedSlotColors: { tire: "#050507", glass: "#0a1830" },
  slotZones: { accent: "body" },
  zoneEffects: {
    body: "Color de la chapa (carrocería y piezas de acento).",
    details: "Color de la chapa de los detalles.",
    accent: "Aristas de luz de la carrocería y los cristales.",
    lights: "Faros, pilotos, ojos y aristas de luz de las piezas de acento.",
  },
  createMaterials(colors) {
    return buildMaterialSet(colors, () => (slot, color) => {
      if (slot === "glow" || slot === "eyes") {
        return tintGlow(new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: slot === "eyes" ? 6 : 3 }));
      }
      if (slot === "glass") {
        return tintBase(
          new MeshStandardMaterial({ color, emissive: "#0a3a66", emissiveIntensity: 0.6, roughness: GLASS_ROUGHNESS, metalness: 0.5 }),
        );
      }
      return tintBase(new MeshStandardMaterial({ color, roughness: PANEL_ROUGHNESS, metalness: 0.85 }));
    });
  },
  geometry: { bevel: 0.1, bevelSegments: 1, rounded: false, cylinderSegments: 24 },
  // Arranque y frenada muy bruscos: `expo.inOut` de GSAP.
  easing: expoInOut,
  renderer: { toneMapping: ACESFilmicToneMapping, exposure: 1.0, transparent: false },
  camera: { fov: 30, sweep: 0.5 },
  background: "radial-gradient(90% 70% at 50% 60%, #0b1430 0%, #04060f 60%, #020309 100%)",
  lights: [
    { kind: "hemisphere", skyColor: "#3050ff", groundColor: "#000000", intensity: 0.6 },
    {
      kind: "directional",
      color: "#9fd8ff",
      intensity: 1.6,
      position: [4, 9, 5],
      shadow: { mapSize: 2048, bias: -0.0005 },
    },
    { kind: "point", color: "#ff3df2", intensity: 18, distance: 14, decay: 2, position: [-4, 2.5, -3] },
    { kind: "point", color: "#19f0ff", intensity: 18, distance: 14, decay: 2, position: [4, 1.5, 4] },
  ],
  environmentMap: null,
  createEnvironment,
  effects: {
    shakeMultiplier: 0.8,
    sparks: { color: "#ff3df2", size: 0.08, speed: DEFAULT_SPARK_SPEED, blending: "additive" },
    eyeLight: DEFAULT_EYE_LIGHT,
    flash: NEON_FLASH,
    edgeLines: {
      thresholdAngle: 30,
      opacity: 0.95,
      // Las aristas cian siguen a la zona Acento y las magenta a la zona Luces; las azules
      // de detalles y neumáticos son fijas (la zona Detalles ya tiñe su chapa).
      colors: {
        primary: { color: "#19f0ff", boost: 2.4, zone: "accent" },
        secondary: { color: "#3b4cff", boost: 1.2 },
        accent: { color: "#ff3df2", boost: 2.4, zone: "lights" },
        tire: { color: "#3b4cff", boost: 1.2 },
        glass: { color: "#19f0ff", boost: 2.4, zone: "accent" },
      },
    },
    createPipeline: createNeonPipeline,
  },
  overlays: {
    front: {
      background: "repeating-linear-gradient(0deg, rgba(255,255,255,.025) 0 1px, transparent 1px 3px)",
      blendMode: "screen",
    },
  },
  // Neón: sin piezas extra (ya se distingue por las aristas de luz), como la referencia.
  kits: { car: [], bike: [], truck: [], jet: [] },
  ui: { accent: "#19F0FF", swatch: "#FF3DF2" },
};

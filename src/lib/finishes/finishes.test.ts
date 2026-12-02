import gsap from "gsap";
import {
  BufferGeometry,
  Color,
  Material,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Texture,
  type WebGLRenderer,
} from "three";
import { describe, expect, it, vi } from "vitest";

import { CAR_RIG } from "@/lib/rigs/car";
import { applyKit } from "@/lib/rigs/kit";
import { poseAt } from "@/lib/rigs/pose";
import { COLOR_SLOTS, type ColorSlot } from "@/lib/rigs/types";
import { GeometryCache } from "@/lib/three/geometry";

import { createComicPipeline, OUTLINE, OUTLINE_LOW_THICKNESS } from "./comic";
import { DETAIL_MESH_FLAG } from "./shared";
import {
  createSlotMaterials,
  DEFAULT_FINISH_ID,
  FINISH_IDS,
  FINISHES,
  getFinish,
  isFinishId,
  nextFinishId,
  parseFinishId,
  ZONE_SLOTS,
} from "./index";
import type { EnvironmentFrame, Finish, FinishId, ZoneColors } from "./types";

/** Paso del barrido de progreso y de las curvas de frenado. */
const SWEEP_STEP = 0.01;
/** Tolerancia al comparar poses y curvas. */
const EPSILON = 1e-9;
/** Diferencia máxima admitida frente a la curva equivalente de GSAP. */
const GSAP_EASE_TOLERANCE = 1e-9;

/** Nombres visibles que fija la tarea. */
const EXPECTED_NAMES: Readonly<Record<FinishId, string>> = {
  "low-poly-plano": "Low-poly plano",
  "metalico-pulido": "Metálico pulido",
  comic: "Cel-shading de cómic",
  neon: "Neón sci-fi",
  juguete: "Juguete de plástico",
  industrial: "Mecha industrial",
  infernal: "Infernal",
};

/** Curva de frenado de la referencia (`partEase` final de cada HTML). */
const REFERENCE_EASE: Readonly<Record<FinishId, string>> = {
  "low-poly-plano": "power2.inOut",
  "metalico-pulido": "power4.inOut",
  comic: "back.inOut(2.6)",
  neon: "expo.inOut",
  juguete: "elastic.out(1, 0.6)",
  industrial: "power4.in",
  infernal: "power3.inOut",
};

/** Acabados cuya curva rebota y se sale de [0, 1] a mitad de camino (documentado). */
const OVERSHOOTING: ReadonlySet<FinishId> = new Set(["comic", "juguete"]);

/** `expo.inOut` de GSAP 3.12.5 (la versión de las referencias; la 3.15 cambió la fórmula). */
function referenceExpoInOut(t: number): number {
  const easeIn = (p: number) => (p ? Math.pow(2, 10 * (p - 1)) : 0);
  return t < 0.5 ? easeIn(t * 2) / 2 : 1 - easeIn((1 - t) * 2) / 2;
}

/** Colores de prueba: mayúsculas, minúsculas y extremos. */
const CUSTOM_ZONES: ZoneColors = {
  body: "#00ff7f",
  details: "#ABCDEF",
  accent: "#000000",
  lights: "#FfFfFf",
};

function sweep(): number[] {
  const values: number[] = [];
  for (let i = 0; i <= Math.round(1 / SWEEP_STEP); i += 1) values.push(i * SWEEP_STEP);
  return values;
}

function kittedCar(finish: Finish) {
  return applyKit(CAR_RIG, finish.kits.car ?? []);
}

function slotsUsedByCar(finish: Finish): Set<ColorSlot> {
  const slots = new Set<ColorSlot>();
  for (const part of kittedCar(finish).parts) {
    slots.add(part.slot);
    for (const s of part.shapes) slots.add(s.slot ?? part.slot);
  }
  return slots;
}

function colorOf(material: Material, key: "color" | "emissive"): Color | null {
  const value: unknown = Reflect.get(material, key);
  return value instanceof Color ? value : null;
}

/** Recursos con `dispose` que cuelgan de un objeto: geometrías, materiales y sus texturas. */
function collectResources(root: Object3D): { geometries: Set<BufferGeometry>; materials: Set<Material>; textures: Set<Texture> } {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((object) => {
    const geometry: unknown = Reflect.get(object, "geometry");
    if (geometry instanceof BufferGeometry) geometries.add(geometry);
    const material: unknown = Reflect.get(object, "material");
    for (const m of Array.isArray(material) ? material : [material]) {
      if (!(m instanceof Material)) continue;
      materials.add(m);
      for (const value of Object.values(m)) if (value instanceof Texture) textures.add(value);
    }
  });
  return { geometries, materials, textures };
}

function frame(overrides: Partial<EnvironmentFrame> = {}): EnvironmentFrame {
  const parts = new Map(CAR_RIG.parts.map((part) => [part.id, new Object3D()] as const));
  return {
    dt: 1 / 60,
    elapsed: 1.25,
    progress: 0.5,
    state: "transforming",
    part: (id) => parts.get(id),
    partIds: [...parts.keys()],
    materials: createSlotMaterials(getFinish(DEFAULT_FINISH_ID)).materials,
    ...overrides,
  };
}

describe("registro de acabados", () => {
  it("registra los siete acabados, con ids únicos y los nombres de la tarea", () => {
    expect(FINISH_IDS).toHaveLength(7);
    expect(new Set(FINISH_IDS).size).toBe(7);
    expect(Object.keys(FINISHES).sort()).toEqual([...FINISH_IDS].sort());
    for (const id of FINISH_IDS) {
      expect(getFinish(id).id).toBe(id);
      expect(getFinish(id).name).toBe(EXPECTED_NAMES[id]);
    }
    expect(new Set(FINISH_IDS.map((id) => getFinish(id).name)).size).toBe(7);
  });

  it("el acabado por defecto es low-poly plano", () => {
    expect(DEFAULT_FINISH_ID).toBe("low-poly-plano");
  });

  it("?finish= acepta los siete ids y cae en el de por defecto con un id desconocido o vacío", () => {
    for (const id of FINISH_IDS) expect(parseFinishId(id)).toBe(id);
    for (const raw of [null, undefined, "", "NEON", "comic ", "metálico", "toString", "__proto__"]) {
      expect(parseFinishId(raw), String(raw)).toBe(DEFAULT_FINISH_ID);
      expect(isFinishId(raw)).toBe(false);
    }
  });

  it("la tecla A recorre los siete acabados en orden y vuelve al primero", () => {
    const visited: FinishId[] = [];
    let id: FinishId = DEFAULT_FINISH_ID;
    for (let i = 0; i < FINISH_IDS.length; i += 1) {
      visited.push(id);
      id = nextFinishId(id);
    }
    expect(visited).toEqual([...FINISH_IDS]);
    expect(id).toBe(DEFAULT_FINISH_ID);
  });
});

describe.each(FINISH_IDS)("acabado %s", (id) => {
  const finish = getFinish(id);

  it("define un material para cada ranura que usa el coche (con su kit) y para las siete ranuras", () => {
    const set = createSlotMaterials(finish);
    const used = slotsUsedByCar(finish);
    expect(used.size).toBeGreaterThanOrEqual(6);
    for (const slot of COLOR_SLOTS) {
      expect(set.materials[slot], slot).toBeInstanceOf(Material);
      expect(new Mesh(undefined, set.materials[slot]).material).toBe(set.materials[slot]);
    }
    set.dispose();
  });

  it("acepta los cuatro colores de zona (mayúsculas y minúsculas) y los aplica a sus ranuras", () => {
    const { materials, dispose } = createSlotMaterials(finish, CUSTOM_ZONES);
    for (const [zone, slot] of Object.entries(ZONE_SLOTS) as [keyof ZoneColors, ColorSlot][]) {
      const expected = new Color(CUSTOM_ZONES[zone]);
      const material = materials[slot];
      if (id === "industrial" && slot === "accent") {
        // Rayas de peligro: la textura lleva su propio color, como en la referencia.
        expect(material).toBeInstanceOf(MeshStandardMaterial);
        expect((material as MeshStandardMaterial).map).toBeInstanceOf(Texture);
        continue;
      }
      const tinted = [colorOf(material, "color"), colorOf(material, "emissive")].some((c) => c?.equals(expected));
      expect(tinted, `${zone} → ${slot}`).toBe(true);
    }
    dispose();
  });

  it("libera materiales y texturas del juego de materiales", () => {
    const { materials, dispose } = createSlotMaterials(finish);
    const spies = Object.values(materials).map((m) => vi.spyOn(m, "dispose"));
    const textures = new Set<Texture>();
    for (const m of Object.values(materials)) for (const v of Object.values(m)) if (v instanceof Texture) textures.add(v);
    const textureSpies = [...textures].map((t) => vi.spyOn(t, "dispose"));
    dispose();
    for (const spy of [...spies, ...textureSpies]) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("tiene curva de frenado con ease(0) = 0, ease(1) = 1 y sin NaN en el barrido", () => {
    expect(finish.easing(0)).toBeCloseTo(0, 12);
    expect(finish.easing(1)).toBe(1);
    let min = Infinity;
    let max = -Infinity;
    for (const t of sweep()) {
      const value = finish.easing(t);
      expect(Number.isFinite(value), `t=${t}`).toBe(true);
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (OVERSHOOTING.has(id)) {
      // Rebote: se sale de [0, 1] a mitad de camino (por eso las piezas se pasan y vuelven).
      expect(min < 0 || max > 1).toBe(true);
    } else {
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(1);
    }
  });

  it("su curva de frenado es la de la referencia de diseño", () => {
    const reference = id === "neon" ? referenceExpoInOut : gsap.parseEase(REFERENCE_EASE[id]);
    for (const t of sweep()) {
      expect(Math.abs(finish.easing(t) - reference(t)), `t=${t}`).toBeLessThanOrEqual(GSAP_EASE_TOLERANCE);
    }
  });

  it("cambiar de acabado no requiere tocar el rig: poseAt con su curva y su kit cumple G4", () => {
    const rig = kittedCar(finish);
    expect(rig.parts.map((p) => p.id)).toEqual(CAR_RIG.parts.map((p) => p.id));
    for (const part of rig.parts) {
      const original = CAR_RIG.parts.find((p) => p.id === part.id);
      expect(part.window).toEqual(original?.window);
      expect(part.robot).toEqual(original?.robot);
      const start = poseAt(part, 0, finish.easing);
      const end = poseAt(part, 1, finish.easing);
      for (let i = 0; i < 3; i += 1) {
        expect(Math.abs((start.position[i] ?? NaN) - (part.vehicle.position[i] ?? NaN))).toBeLessThanOrEqual(EPSILON);
        expect(Math.abs((start.rotation[i] ?? NaN) - (part.vehicle.rotation[i] ?? NaN))).toBeLessThanOrEqual(EPSILON);
        expect(Math.abs((end.position[i] ?? NaN) - (part.robot.position[i] ?? NaN))).toBeLessThanOrEqual(EPSILON);
        expect(Math.abs((end.rotation[i] ?? NaN) - (part.robot.rotation[i] ?? NaN))).toBeLessThanOrEqual(EPSILON);
      }
      expect(start.scale).toBe(part.vehicle.scale);
      expect(end.scale).toBe(part.robot.scale);
      for (const p of sweep()) {
        const pose = poseAt(part, p, finish.easing);
        for (const v of [...pose.position, ...pose.rotation, pose.scale]) {
          expect(Number.isFinite(v), `${part.id} p=${p}`).toBe(true);
        }
      }
    }
  });

  it("su kit solo apunta a piezas del coche y genera geometrías finitas", () => {
    const baseIds = new Set(CAR_RIG.parts.flatMap((p) => [p.id, p.baseId]));
    expect(finish.kits.car).toBeDefined();
    for (const addition of finish.kits.car ?? []) expect(baseIds.has(addition.partId), addition.partId).toBe(true);
    const cache = new GeometryCache(finish.geometry);
    for (const part of kittedCar(finish).parts) {
      for (const s of part.shapes) {
        const positions = cache.get(s.primitive).getAttribute("position");
        expect(positions.count).toBeGreaterThan(0);
        for (let i = 0; i < positions.array.length; i += 1) expect(Number.isFinite(positions.array[i])).toBe(true);
      }
    }
    cache.dispose();
  });

  it.each(["high", "low"] as const)("construye su entorno (calidad %s), lo anima sin errores y lo libera entero", (quality) => {
    const environment = finish.createEnvironment({ quality });
    expect(environment.object.children.length).toBeGreaterThan(0);
    const { geometries, materials, textures } = collectResources(environment.object);
    const spies = [...geometries, ...materials, ...textures].map((r) => vi.spyOn(r, "dispose"));
    for (const state of ["vehicle", "transforming", "robot", "reverting"] as const) {
      expect(() => environment.update?.(frame({ state }))).not.toThrow();
    }
    expect(() => environment.onLock?.()).not.toThrow();
    expect(() => environment.setSize?.(1280, 720, 1)).not.toThrow();
    environment.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
  });

  it("declara luces con sombras de mapa acotado (2048 como máximo) y un fondo CSS", () => {
    const shadowed = finish.lights.filter((light) => "shadow" in light && light.shadow);
    expect(shadowed.length).toBeGreaterThanOrEqual(1);
    for (const light of shadowed) {
      if ("shadow" in light && light.shadow) expect(light.shadow.mapSize).toBeLessThanOrEqual(2048);
    }
    expect(finish.background.length).toBeGreaterThan(0);
  });

  it("el fondo es opaco si y solo si el lienzo no es transparente", () => {
    const environment = finish.createEnvironment({ quality: "high" });
    expect(environment.background === null).toBe(finish.renderer.transparent);
    environment.dispose();
  });
});

describe("efectos de los acabados", () => {
  it("solo el cómic, el neón y el infernal tienen postproceso (contorno o resplandor)", () => {
    const withPipeline = FINISH_IDS.filter((id) => getFinish(id).effects.createPipeline !== undefined);
    expect(withPipeline).toEqual(["comic", "neon", "infernal"]);
  });

  /**
   * Renderer falso: anota, en cada `render`, si borra el lienzo, cuántas mallas
   * visibles hay y el grosor del contorno de los materiales puestos.
   */
  function comicRenderSpy(quality: "high" | "low") {
    const calls: { autoClear: unknown; visibleMeshes: number; thickness: number | null }[] = [];
    const scene = new Scene();
    const renderer = {
      autoClear: true,
      shadowMap: { enabled: true },
      render() {
        let visibleMeshes = 0;
        let thickness: number | null = null;
        scene.traverseVisible((object) => {
          if (!(object instanceof Mesh)) return;
          visibleMeshes += 1;
          const uniform: unknown = Reflect.get(object.material, "uniforms");
          const value = uniform && typeof uniform === "object" ? Reflect.get(uniform, "outlineThickness") : undefined;
          if (value && typeof value === "object") thickness = Number(Reflect.get(value, "value"));
        });
        calls.push({ autoClear: this.autoClear, visibleMeshes, thickness });
      },
    };
    const set = createSlotMaterials(getFinish("comic"));
    const geometry = new GeometryCache(getFinish("comic").geometry).get({ kind: "box", width: 1, height: 1, depth: 1 });
    const body = new Mesh(geometry, set.materials.primary);
    const detail = new Mesh(geometry, set.materials.accent);
    detail.userData[DETAIL_MESH_FLAG] = true;
    scene.add(body, detail);
    const pipeline = createComicPipeline({
      renderer: renderer as unknown as WebGLRenderer,
      scene,
      camera: new PerspectiveCamera(),
      quality,
    });
    pipeline.render({ state: "vehicle" });
    return { calls, renderer, detail, cleanup: () => (pipeline.dispose(), set.dispose()) };
  }

  it.each(["high", "low"] as const)(
    "el contorno del cómic borra el lienzo en cada render (autoClear = true), calidad %s",
    (quality) => {
      const { calls, renderer, cleanup } = comicRenderSpy(quality);
      // Primer render: la escena borrando el lienzo; segundo: el contorno, sin borrar encima.
      expect(calls.map((c) => c.autoClear)).toEqual([true, false]);
      expect(renderer.autoClear).toBe(true);
      cleanup();
    },
  );

  it("con calidad baja el contorno del cómic es más fino y se salta las mallas de detalle", () => {
    const high = comicRenderSpy("high");
    const low = comicRenderSpy("low");
    expect(high.calls[1]).toMatchObject({ visibleMeshes: 2, thickness: OUTLINE.defaultThickness });
    expect(low.calls[1]).toMatchObject({ visibleMeshes: 1, thickness: OUTLINE_LOW_THICKNESS });
    expect(OUTLINE_LOW_THICKNESS).toBeLessThan(OUTLINE.defaultThickness);
    // La escena se dibuja entera en los dos casos y la malla de detalle vuelve a ser visible.
    expect(low.calls[0]?.visibleMeshes).toBe(2);
    expect(low.detail.visible).toBe(true);
    high.cleanup();
    low.cleanup();
  });

  it("el neón dibuja aristas de luz en las ranuras de chapa y no en ojos ni luces", () => {
    const edges = getFinish("neon").effects.edgeLines;
    expect(edges?.thresholdAngle).toBe(30);
    expect(Object.keys(edges?.colors ?? {}).sort()).toEqual(["accent", "glass", "primary", "secondary", "tire"]);
  });

  it("los rótulos del cómic y las capas HTML son los de la referencia", () => {
    expect(getFinish("comic").overlays.burst?.lock).toBe("¡CLAC!");
    expect(getFinish("comic").overlays.burst?.land).toBe("¡BRRUM!");
    expect(getFinish("comic").overlays.speedLines).toContain("repeating-conic-gradient");
    expect(getFinish("neon").overlays.front?.blendMode).toBe("screen");
    expect(getFinish("infernal").overlays.front?.background).toContain("radial-gradient");
  });

  it("el kit del juguete agranda las ruedas y levanta el coche lo justo para que apoyen", () => {
    const rig = kittedCar(getFinish("juguete"));
    for (const id of ["wheelFR", "wheelFL", "wheelRR", "wheelRL"]) {
      const before = CAR_RIG.parts.find((p) => p.id === id);
      const after = rig.parts.find((p) => p.id === id);
      expect(after?.vehicle.position[1]).toBeCloseTo((before?.vehicle.position[1] ?? NaN) + 0.1, 12);
      expect(after?.vehicle.position[0]).toBe(before?.vehicle.position[0]);
      for (const s of after?.shapes ?? []) expect(s.scale).toEqual([1.28, 1.15, 1.28]);
    }
  });
});

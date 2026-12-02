import gsap from "gsap";
import { Color, Fog, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";

import { CAR_RIG } from "@/lib/rigs/car";
import { applyKit } from "@/lib/rigs/kit";
import type { ColorSlot } from "@/lib/rigs/types";

import { createSlotMaterials, DEFAULT_FINISH_ID, FINISHES, getFinish, resolveSlotColors, slotZones } from "./index";
import { LOW_POLY_PLANO, lowPolyScenery } from "./low-poly-plano";
import type { ZoneColors } from "./types";

/** Paso del barrido de la curva de frenado. */
const EASE_STEP = 0.01;
/** Diferencia máxima admitida frente a la curva equivalente de GSAP. */
const GSAP_EASE_TOLERANCE = 1e-9;

/** Colores de prueba: mayúsculas, minúsculas y extremos. */
const CUSTOM_ZONES: ZoneColors = {
  body: "#00ff7f",
  details: "#ABCDEF",
  accent: "#000000",
  lights: "#FfFfFf",
};

function slotsUsedByCar(): Set<ColorSlot> {
  const rig = applyKit(CAR_RIG, LOW_POLY_PLANO.kits.car ?? []);
  const slots = new Set<ColorSlot>();
  for (const part of rig.parts) {
    slots.add(part.slot);
    for (const s of part.shapes) slots.add(s.slot ?? part.slot);
  }
  return slots;
}

function standard(material: unknown): MeshStandardMaterial {
  expect(material).toBeInstanceOf(MeshStandardMaterial);
  return material as MeshStandardMaterial;
}

describe("registro de acabados", () => {
  it("el acabado por defecto es low-poly plano", () => {
    expect(DEFAULT_FINISH_ID).toBe("low-poly-plano");
    expect(getFinish(DEFAULT_FINISH_ID)).toBe(LOW_POLY_PLANO);
    expect(FINISHES["low-poly-plano"].name).toBe("Low-poly plano");
  });
});

describe("acabado low-poly plano", () => {
  it("define un material para cada ranura que usa el rig del coche (con su kit)", () => {
    const { materials } = createSlotMaterials(LOW_POLY_PLANO);
    const used = slotsUsedByCar();
    expect(used.size).toBeGreaterThanOrEqual(7);
    for (const slot of used) {
      expect(materials[slot], slot).toBeDefined();
      expect(new Mesh(undefined, materials[slot]).material).toBe(materials[slot]);
    }
  });

  it("usa los colores por defecto de la referencia; los faros siguen a la zona Luces", () => {
    const colors = resolveSlotColors(LOW_POLY_PLANO);
    expect(colors).toEqual({
      primary: "#E4573D",
      secondary: "#33414F",
      accent: "#FFD166",
      eyes: "#7AF0FF",
      glow: "#7AF0FF",
      tire: "#262b33",
      glass: "#4e7390",
    });
  });

  it("acepta los cuatro colores de zona y los aplica a sus ranuras", () => {
    const { materials } = createSlotMaterials(LOW_POLY_PLANO, CUSTOM_ZONES);
    for (const [slot, zone] of Object.entries(slotZones(LOW_POLY_PLANO)) as [ColorSlot, keyof ZoneColors][]) {
      const expected = new Color(CUSTOM_ZONES[zone]);
      expect(standard(materials[slot]).color.equals(expected), `${zone} → ${slot}`).toBe(true);
    }
    // Las ranuras fijas no dependen de las zonas.
    expect(standard(materials.tire).color.equals(new Color("#262b33"))).toBe(true);
  });

  it("los ojos y los faros son emisivos; el resto es mate y facetado", () => {
    const { materials } = createSlotMaterials(LOW_POLY_PLANO);
    expect(standard(materials.eyes).emissiveIntensity).toBe(2.2);
    expect(standard(materials.glow).emissiveIntensity).toBe(1.2);
    expect(standard(materials.primary).flatShading).toBe(true);
    expect(standard(materials.primary).roughness).toBe(0.88);
    expect(standard(materials.glass).roughness).toBe(0.45);
  });

  it("tiene una curva de frenado con ease(0) = 0 y ease(1) = 1, monótona", () => {
    expect(LOW_POLY_PLANO.easing(0)).toBe(0);
    expect(LOW_POLY_PLANO.easing(1)).toBe(1);
    let previous = 0;
    for (let t = EASE_STEP; t <= 1 + 1e-9; t += EASE_STEP) {
      const value = LOW_POLY_PLANO.easing(Math.min(t, 1));
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });

  it("su curva de frenado equivale a power2.inOut de GSAP (la de la referencia)", () => {
    const reference = gsap.parseEase("power2.inOut");
    for (let t = 0; t <= 1 + 1e-9; t += EASE_STEP) {
      const x = Math.min(t, 1);
      expect(Math.abs(LOW_POLY_PLANO.easing(x) - reference(x))).toBeLessThanOrEqual(GSAP_EASE_TOLERANCE);
    }
  });

  it("define iluminación con una luz que proyecta sombras de mapa acotado", () => {
    const shadowed = LOW_POLY_PLANO.lights.filter((light) => light.kind === "directional" && light.shadow);
    expect(shadowed).toHaveLength(1);
    const [sun] = shadowed;
    if (sun?.kind === "directional") expect(sun.shadow?.mapSize).toBeLessThanOrEqual(2048);
  });

  it("construye un entorno con peana, rocas, colinas y niebla, y lo libera", () => {
    const environment = LOW_POLY_PLANO.createEnvironment({ quality: "high" });
    expect(environment.object.children).toHaveLength(2 + 9 + 11);
    expect(environment.fog).toBeInstanceOf(Fog);
    const fog = environment.fog as Fog;
    expect(fog.near).toBe(18);
    expect(fog.far).toBe(40);
    expect(environment.background).toBeNull();
    expect(() => environment.dispose()).not.toThrow();
  });

  it("coloca la decoración de forma determinista", () => {
    expect(lowPolyScenery()).toEqual(lowPolyScenery());
    const { rocks, hills } = lowPolyScenery();
    expect(rocks).toHaveLength(9);
    expect(hills).toHaveLength(11);
    for (const rock of rocks) {
      expect(Math.hypot(rock.position[0], rock.position[2])).toBeGreaterThan(5.6 * 0.9);
    }
    for (const hill of hills) {
      expect(hill.radialSegments).toBeGreaterThanOrEqual(5);
      expect(hill.radialSegments).toBeLessThanOrEqual(7);
    }
  });

  it("no tiene postproceso (no lo necesita)", () => {
    expect(LOW_POLY_PLANO.effects.createPipeline).toBeUndefined();
  });
});

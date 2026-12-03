import { expect, test } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { DEFAULT_FINISH_ID, FINISHES, readGpuMemory, type GpuMemory } from "./utils/finishes";
import { productionDetails } from "./utils/production";
import { checkCanvasResolution, sizeDetails } from "./utils/resolution";
import { openScene, readStateTransitions, recordStateTransitions, statesOnly, STATE_TIMEOUT } from "./utils/transform";
import { checkTransformCycle, MIN_TOP_MARGIN, readRigBounds, vehicle, VEHICLES, type VehicleId } from "./utils/vehicles";

/**
 * El camión y el caza en escritorio (proyecto «escritorio»):
 * - con cada uno de los siete acabados, transformación completa con capturas
 *   distintas y animación real (CA4);
 * - atajos 3 y 4 y botones Camión y Caza en vivo, bloqueados durante la
 *   transformación, y memoria de GPU estable tras ciclos por los cuatro
 *   vehículos (CA6);
 * - el robot cabe por arriba con la cámara épica final (alcance 4).
 *
 * Los colores por zona están en `camion-caza-colores-escritorio.spec.ts` y el
 * móvil en `camion-caza-movil.spec.ts`: separados, los fragmentos del CI no
 * acumulan todas las pruebas pesadas en uno solo.
 */
const VEHICLE_TEST_TIMEOUT = 240_000;
/** Vueltas coche → moto → camión → caza → coche en la prueba de memoria. */
const MEMORY_LAPS = 3;
const NEW_VEHICLES = ["truck", "jet"] as const satisfies readonly VehicleId[];

test.describe("camión y caza en escritorio", () => {
  test.describe.configure({ timeout: VEHICLE_TEST_TIMEOUT });

  for (const finish of FINISHES) {
    for (const id of NEW_VEHICLES) {
      // Con el acabado por defecto, también en el subconjunto de producción.
      test(`${vehicle(id).name.toLowerCase()} · ${finish.name}: transforma y vuelve sin errores, con capturas distintas y animación real`, finish.id === DEFAULT_FINISH_ID ? productionDetails() : {}, async ({
        page,
      }, testInfo) => {
        const errors = collectBrowserErrors(page);
        await checkTransformCycle(page, testInfo, id, finish.id);
        expect(errors).toEqual([]);
      });
    }
  }

  test("los atajos 3 y 4 y los botones Camión y Caza cambian el vehículo en vivo, como vehículo y como robot, y no durante la transformación", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const radio = (id: VehicleId) => page.getByRole("radio", { name: vehicle(id).name });
    await expect(scene).toHaveAttribute("data-vehicle", "car");

    // Ninguna opción del selector está desactivada ni anuncia «Pronto».
    for (const v of VEHICLES) {
      await expect(radio(v.id)).not.toHaveAttribute("aria-disabled", "true");
      await expect(radio(v.id)).not.toContainText("Pronto");
    }

    // Vehículo: atajos 3 y 4, y botones.
    for (const id of NEW_VEHICLES) {
      await page.keyboard.press(vehicle(id).key);
      await expect(scene).toHaveAttribute("data-vehicle", id);
      await expect(radio(id)).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("img", { name: new RegExp(vehicle(id).phrase) })).toBeVisible();
    }
    await radio("truck").click();
    await expect(scene).toHaveAttribute("data-vehicle", "truck");
    await radio("jet").click();
    await expect(scene).toHaveAttribute("data-vehicle", "jet");
    await page.keyboard.press("3");
    await expect(scene).toHaveAttribute("data-vehicle", "truck");

    // Durante la transformación no cambia: el grupo se desactiva y ni el atajo ni el clic actúan.
    await recordStateTransitions(scene);
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "transforming");
    await expect(radio("jet")).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("4");
    // Playwright no hace clic en un control `aria-disabled`: se despacha el clic directamente.
    await radio("jet").dispatchEvent("click");
    await expect(scene).toHaveAttribute("data-vehicle", "truck");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(scene).toHaveAttribute("data-vehicle", "truck");
    await expect(radio("jet")).not.toHaveAttribute("aria-disabled", "true");

    // Robot: el cambio es en vivo y el robot sigue siendo robot.
    await page.keyboard.press("4");
    await expect(scene).toHaveAttribute("data-vehicle", "jet");
    await expect(scene).toHaveAttribute("data-transform-state", "robot");
    await radio("truck").click();
    await expect(scene).toHaveAttribute("data-vehicle", "truck");
    await page.keyboard.press("4");
    await expect(scene).toHaveAttribute("data-vehicle", "jet");
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(statesOnly(await readStateTransitions(page))).toEqual(["transforming", "robot", "reverting", "vehicle"]);
    await expect(scene).toHaveAttribute("data-vehicle", "jet");
    expect(errors).toEqual([]);
  });

  test("tras ciclos coche → moto → camión → caza → coche, la memoria de GPU vuelve a los mismos valores por vehículo", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1", { stableFrames: false });
    const first = new Map<VehicleId, GpuMemory>();
    let firstLapPrograms: number | null = null;
    const initial = await readGpuMemory(page, "car");
    test.info().annotations.push({ type: "memoria inicial (coche)", description: JSON.stringify(initial) });
    first.set("car", initial);
    // Orden de cada vuelta: moto, camión, caza y vuelta al coche (atajos 2, 3, 4 y 1).
    const lapOrder = [vehicle("bike"), vehicle("truck"), vehicle("jet"), vehicle("car")];
    for (let lap = 1; lap <= MEMORY_LAPS; lap += 1) {
      const lapMemory: string[] = [];
      let carPrograms = NaN;
      for (const v of lapOrder) {
        await page.keyboard.press(v.key);
        await expect(scene).toHaveAttribute("data-vehicle", v.id);
        const memory = await readGpuMemory(page, v.id);
        lapMemory.push(`${v.id} ${JSON.stringify(memory)}`);
        const reference = first.get(v.id);
        if (reference) {
          // Geometrías y texturas: las de cada rig, sin crecer entre vueltas.
          expect(memory.geometries, `${v.id} · vuelta ${lap}`).toBe(reference.geometries);
          expect(memory.textures, `${v.id} · vuelta ${lap}`).toBe(reference.textures);
        } else {
          first.set(v.id, memory);
        }
        if (v.id === "car") carPrograms = memory.programs;
      }
      test.info().annotations.push({ type: `vuelta ${lap}`, description: lapMemory.join(" · ") });
      // Programas: la caché de three.js puede crecer en la primera vuelta, no después.
      firstLapPrograms ??= carPrograms;
      expect(carPrograms, `programas · vuelta ${lap}`).toBe(firstLapPrograms);
    }
    expect(errors).toEqual([]);
  });

  // El acabado con el campo de visión más cerrado (metálico, 28°) es el que más aprieta el encuadre.
  for (const id of NEW_VEHICLES) {
    test(`${vehicle(id).name.toLowerCase()}: con la cámara épica final, el robot cabe por arriba en escritorio`, sizeDetails(true), async ({
      page,
    }, testInfo) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, `/?vehicle=${id}&finish=metalico-pulido&debug=1`, { stableFrames: false });
      await checkCanvasResolution(page, scene, testInfo);
      await page.getByRole("button", { name: "Transformar" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      const bounds = await readRigBounds(page);
      testInfo.annotations.push({ type: "robot en pantalla (arriba · abajo)", description: `${bounds.top} · ${bounds.bottom}` });
      expect(bounds.top).toBeGreaterThan(MIN_TOP_MARGIN);
      expect(bounds.bottom).toBeGreaterThan(bounds.top);
      expect(errors).toEqual([]);
    });
  }
});

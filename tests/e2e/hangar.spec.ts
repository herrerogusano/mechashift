import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import { finishRadio } from "./utils/finishes";
import {
  clickNav,
  countVehicles,
  e2eDataClient,
  E2E_PREFIX,
  hangar,
  hangarCard,
  MISSING_SESSION_VARS,
  openHangarWithKey,
  removeE2EVehicles,
  SESSION_SKIP_MESSAGE,
  signInThroughUI,
  signOutThroughUI,
} from "./utils/garage";
import { productionDetails } from "./utils/production";
import { sizeDetails } from "./utils/resolution";
import { openScene, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import { closeColorEditor, openColorEditor, showFinishOptions, typeHex } from "./utils/ui";

/**
 * Hangar con sesión contra el proyecto real de Supabase (proyectos
 * «escritorio» y «movil»): entrar, guardar un vehículo con nombre con
 * acentos, recargar y verlo, cargarlo (vehículo, acabado y colores),
 * transformar y ver el contador, borrarlo y salir. axe con vehículos en el
 * hangar y en las ventanas de guardar y borrar.
 *
 * Solo con `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
 * `E2E_USER_EMAIL` y `E2E_USER_PASSWORD`; si falta alguna, se omite con un
 * mensaje. Los vehículos creados llevan el prefijo `E2E ` y se borran al
 * terminar: el hangar del usuario queda como estaba.
 */
const TEST_TIMEOUT = 240_000;

if (MISSING_SESSION_VARS.length > 0) console.warn(`[e2e] ${SESSION_SKIP_MESSAGE}`);

test.describe("hangar con sesión (proyecto real)", () => {
  test.skip(MISSING_SESSION_VARS.length > 0, SESSION_SKIP_MESSAGE);
  test.describe.configure({ timeout: TEST_TIMEOUT });

  let data: SupabaseClient;
  let countBefore = 0;

  test.beforeEach(async () => {
    data = await e2eDataClient();
    await removeE2EVehicles(data);
    countBefore = await countVehicles(data);
  });

  test.afterEach(async () => {
    await removeE2EVehicles(data);
    expect(await countVehicles(data), "el hangar del usuario de las E2E queda como estaba").toBe(countBefore);
    await data.auth.signOut();
  });

  // En escritorio, a tamaño real: con la densidad 0,5, axe en el hangar deja ocupado el proceso de la GPU
  // de SwiftShader y el clic en «Cargar» se para 4–6 s, más que los 5 s del aviso «cargado en el taller»
  // (ver `playwright.config.ts`). En móvil (densidad 0,75) no pasa: el proyecto «movil» no filtra por
  // la etiqueta, así que allí se ejecuta a su densidad reducida aunque el informe muestre `@tamano-real`
  // (las etiquetas son fijas por prueba y no pueden depender del proyecto).
  test("guardar, recargar y persistir, cargar, contar la transformación y borrar", productionDetails(...sizeDetails(true).tag), async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const name = `${E2E_PREFIX}Ñandú ágil ${testInfo.project.name} ${Date.now().toString(36)}`;
    expect([...name].length).toBeLessThanOrEqual(40);

    let scene = await openScene(page, "/", { stableFrames: false });
    await signInThroughUI(page, scene);

    // Combinación: Cómic con dos colores propios (uno escrito en minúsculas).
    await showFinishOptions(page);
    await finishRadio(page, "comic").click();
    await waitForFinish(scene, "comic");
    await openColorEditor(page);
    await typeHex(page, "Carrocería", "#12ab9f");
    await typeHex(page, "Luces", "FFEE00");
    await closeColorEditor(page);
    const colors = (await scene.getAttribute("data-colors")) ?? "";
    expect(colors.split(",")[0]).toBe("#12AB9F");
    expect(colors.split(",")[3]).toBe("#FFEE00");

    // Guardar: nombre vacío rechazado; con acentos, guardado.
    const saveButton = page.getByRole("button", { name: "Guardar en el hangar" });
    await saveButton.click();
    const saveDialog = page.getByTestId("save-dialog");
    await expect(saveDialog).toBeVisible();
    await expect(saveDialog).toHaveAccessibleName("Guardar en el hangar");
    await expect(saveDialog).toContainText("Coche · Cómic");
    await saveDialog.getByLabel("Nombre del vehículo").fill("   ");
    await saveDialog.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(saveDialog.getByRole("alert")).toHaveText("Escribe un nombre para el vehículo.");
    expect(await blockingViolations(page), "ventana Guardar con error").toEqual([]);
    await saveDialog.getByLabel("Nombre del vehículo").fill(`  ${name}  `);
    await saveDialog.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(saveDialog).toHaveCount(0);
    await expect(page.getByTestId("notice")).toHaveText(`«${name}» guardado en el hangar.`);
    await expect(scene).not.toHaveAttribute("data-garage-active", "");
    await expect(saveButton).toBeFocused();

    // Recargar: la sesión y el vehículo persisten; el taller vuelve a los valores por defecto.
    await page.reload();
    scene = await openScene(page, "/", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-garage", "signed-in");
    await expect(scene).toHaveAttribute("data-finish", "low-poly-plano");
    await openHangarWithKey(page);
    const card = hangarCard(page, name);
    await expect(card).toBeVisible();
    await expect(card).toContainText("Coche · Cómic");
    await expect(card).toContainText("Transformado 0 veces");
    await expect(card).toContainText("Colores: carrocería #12AB9F");
    const count = await countVehicles(data);
    await expect(page.getByTestId("hangar-count")).toContainText(`${count} de 20 huecos ocupados`);
    await expect(hangar(page).getByRole("listitem")).toHaveCount(20);
    expect(await blockingViolations(page), "hangar con vehículos").toEqual([]);

    // Cargar: vehículo, acabado y colores guardados (los colores prevalecen sobre los del acabado).
    await card.getByRole("button", { name: `Cargar ${name}` }).click();
    await expect(scene).toHaveAttribute("data-view", "workshop");
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await waitForFinish(scene, "comic");
    await expect(scene).toHaveAttribute("data-colors", colors);
    await expect(page.getByTestId("notice")).toHaveText(`«${name}» cargado en el taller.`);
    await expect(page.getByRole("button", { name: "Transformar" })).toBeFocused();

    // Transformar: al llegar a robot, el contador del vehículo sube a 1 (en la base de datos y en la tarjeta).
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect
      .poll(async () => {
        const { data: row } = await data.from("garage_vehicles").select("transform_count").eq("name", name).single();
        return row?.transform_count;
      })
      .toBe(1);
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await clickNav(page, "Hangar");
    await expect(hangarCard(page, name)).toContainText("Transformado 1 vez");
    await expect(hangarCard(page, name)).toContainText("En el taller");

    // Borrar: confirmación accesible; Cancelar devuelve el foco y no borra.
    const deleteButton = hangarCard(page, name).getByRole("button", { name: `Borrar ${name}` });
    await deleteButton.click();
    const confirm = page.getByRole("alertdialog", { name: `¿Borrar «${name}»?` });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
    expect(await blockingViolations(page), "confirmación de borrado").toEqual([]);
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(deleteButton).toBeFocused();
    await expect(hangarCard(page, name)).toBeVisible();

    await deleteButton.click();
    await confirm.getByRole("button", { name: "Borrar" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(hangarCard(page, name)).toHaveCount(0);
    await expect(page.getByTestId("notice")).toHaveText(`«${name}» borrado del hangar.`);
    await expect(page.getByRole("heading", { level: 2, name: "Hangar" })).toBeFocused();
    await expect(page.getByTestId("hangar-count")).toContainText(`${count - 1} de 20 huecos ocupados`);
    expect(await countVehicles(data)).toBe(countBefore);

    await signOutThroughUI(page, scene);
    await expect(hangar(page)).toContainText("Entra para guardar");
    expect(errors).toEqual([]);
  });

  test("una moto: guardar, recargar, cargarla (vehículo, acabado y colores) y borrarla", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const name = `${E2E_PREFIX}Moto Ñ ${testInfo.project.name} ${Date.now().toString(36)}`;
    expect([...name].length).toBeLessThanOrEqual(40);

    let scene = await openScene(page, "/?vehicle=bike", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await signInThroughUI(page, scene);

    // Combinación: moto infernal con dos colores propios (uno en minúsculas).
    await showFinishOptions(page);
    await finishRadio(page, "infernal").click();
    await waitForFinish(scene, "infernal");
    await openColorEditor(page);
    await typeHex(page, "Acento", "#a1b2c3");
    await typeHex(page, "Luces", "00FF88");
    await closeColorEditor(page);
    const colors = (await scene.getAttribute("data-colors")) ?? "";
    expect(colors.split(",")[2]).toBe("#A1B2C3");
    expect(colors.split(",")[3]).toBe("#00FF88");

    await page.getByRole("button", { name: "Guardar en el hangar" }).click();
    const saveDialog = page.getByTestId("save-dialog");
    await expect(saveDialog).toContainText("Moto · Infernal");
    await saveDialog.getByLabel("Nombre del vehículo").fill(name);
    await saveDialog.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(saveDialog).toHaveCount(0);
    await expect(page.getByTestId("notice")).toHaveText(`«${name}» guardado en el hangar.`);
    const { data: row } = await data.from("garage_vehicles").select("vehicle, finish").eq("name", name).single();
    expect(row).toEqual({ vehicle: "bike", finish: "infernal" });

    // Recargar sin parámetros: el taller vuelve al coche y la moto sigue en el hangar, con su miniatura.
    scene = await openScene(page, "/", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-garage", "signed-in");
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await openHangarWithKey(page);
    const card = hangarCard(page, name);
    await expect(card).toBeVisible();
    await expect(card).toContainText("Moto · Infernal");
    // Miniatura de la moto (dos ruedas de contorno), con sus colores: faro con la zona Luces.
    await expect(card.locator('[data-thumb-vehicle="bike"] svg')).toBeVisible();
    await expect(card.locator('[data-thumb-vehicle="bike"] circle[fill="#00FF88"]')).toHaveCount(1);

    // Cargar: moto, acabado y colores guardados.
    await card.getByRole("button", { name: `Cargar ${name}` }).click();
    await expect(scene).toHaveAttribute("data-view", "workshop");
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await waitForFinish(scene, "infernal");
    await expect(scene).toHaveAttribute("data-colors", colors);
    await expect(page.getByRole("radio", { name: "Moto" })).toHaveAttribute("aria-checked", "true");

    // Borrar.
    await clickNav(page, "Hangar");
    await hangarCard(page, name).getByRole("button", { name: `Borrar ${name}` }).click();
    const confirm = page.getByRole("alertdialog", { name: `¿Borrar «${name}»?` });
    await confirm.getByRole("button", { name: "Borrar" }).click();
    await expect(hangarCard(page, name)).toHaveCount(0);
    expect(await countVehicles(data)).toBe(countBefore);

    await signOutThroughUI(page, scene);
    expect(errors).toEqual([]);
  });

  test("un camión y un caza: guardar, recargar, cargarlos (vehículo, acabado y colores) y borrarlos", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const stamp = `${testInfo.project.name} ${Date.now().toString(36)}`;
    const entries = [
      { id: "truck", label: "Camión", key: "3", finish: "industrial", finishName: "Industrial", name: `${E2E_PREFIX}Camión Ñ ${stamp}`, accent: "#c0ffee", lights: "FF8800" },
      { id: "jet", label: "Caza", key: "4", finish: "neon", finishName: "Neón", name: `${E2E_PREFIX}Caza Á ${stamp}`, accent: "#0a0B0c", lights: "7FFF00" },
    ] as const;
    for (const entry of entries) expect([...entry.name].length).toBeLessThanOrEqual(40);

    let scene = await openScene(page, "/", { stableFrames: false });
    await signInThroughUI(page, scene);
    const saved = new Map<string, string>();
    for (const entry of entries) {
      // Vehículo con el atajo, acabado y dos colores propios (uno en minúsculas).
      await page.keyboard.press(entry.key);
      await expect(scene).toHaveAttribute("data-vehicle", entry.id);
      await showFinishOptions(page);
      await finishRadio(page, entry.finish).click();
      await waitForFinish(scene, entry.finish);
      await openColorEditor(page);
      await typeHex(page, "Acento", entry.accent);
      await typeHex(page, "Luces", entry.lights);
      await closeColorEditor(page);
      const colors = (await scene.getAttribute("data-colors")) ?? "";
      expect(colors.split(",")[2]).toBe(entry.accent.toUpperCase());
      expect(colors.split(",")[3]).toBe(`#${entry.lights}`);
      saved.set(entry.id, colors);

      await page.getByRole("button", { name: "Guardar en el hangar" }).click();
      const saveDialog = page.getByTestId("save-dialog");
      await expect(saveDialog).toContainText(`${entry.label} · ${entry.finishName}`);
      await saveDialog.getByLabel("Nombre del vehículo").fill(entry.name);
      await saveDialog.getByRole("button", { name: "Guardar", exact: true }).click();
      await expect(saveDialog).toHaveCount(0);
      await expect(page.getByTestId("notice")).toHaveText(`«${entry.name}» guardado en el hangar.`);
      const { data: row } = await data.from("garage_vehicles").select("vehicle, finish").eq("name", entry.name).single();
      expect(row).toEqual({ vehicle: entry.id, finish: entry.finish });
    }

    // Recargar sin parámetros: el taller vuelve al coche y los dos siguen en el hangar, con su miniatura.
    scene = await openScene(page, "/", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-garage", "signed-in");
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    for (const entry of entries) {
      await openHangarWithKey(page);
      const card = hangarCard(page, entry.name);
      await expect(card).toBeVisible();
      await expect(card).toContainText(`${entry.label} · ${entry.finishName}`);
      await expect(card.locator(`[data-thumb-vehicle="${entry.id}"] svg`)).toBeVisible();
      await expect(card.locator(`[data-thumb-vehicle="${entry.id}"] circle[fill="#${entry.lights}"]`)).toHaveCount(1);

      // Cargar: vehículo, acabado y colores guardados.
      await card.getByRole("button", { name: `Cargar ${entry.name}` }).click();
      await expect(scene).toHaveAttribute("data-view", "workshop");
      await expect(scene).toHaveAttribute("data-vehicle", entry.id);
      await waitForFinish(scene, entry.finish);
      await expect(scene).toHaveAttribute("data-colors", saved.get(entry.id) ?? "");
      await expect(page.getByRole("radio", { name: entry.label })).toHaveAttribute("aria-checked", "true");
    }

    // Borrar los dos.
    await clickNav(page, "Hangar");
    for (const entry of entries) {
      await hangarCard(page, entry.name).getByRole("button", { name: `Borrar ${entry.name}` }).click();
      const confirm = page.getByRole("alertdialog", { name: `¿Borrar «${entry.name}»?` });
      await confirm.getByRole("button", { name: "Borrar" }).click();
      await expect(hangarCard(page, entry.name)).toHaveCount(0);
    }
    expect(await countVehicles(data)).toBe(countBefore);

    await signOutThroughUI(page, scene);
    expect(errors).toEqual([]);
  });

  test("credenciales incorrectas: mensaje en español y sin sesión", async ({ page }) => {
    // Errores de consola con su origen: el 400 tolerado debe venir del endpoint de contraseña de Auth.
    const errors: { text: string; url: string }[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push({ text: message.text(), url: message.location().url });
    });
    page.on("pageerror", (error) => errors.push({ text: `pageerror: ${error.message}`, url: "" }));
    const scene = await openScene(page, "/", { stableFrames: false });
    await clickNav(page, "Entrar");
    const dialog = page.getByTestId("auth-dialog");
    await dialog.getByLabel("Correo electrónico").fill(process.env.E2E_USER_EMAIL ?? "");
    await dialog.getByLabel("Contraseña").fill("contraseña-equivocada-Ñ1");
    await dialog.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
    await expect(scene).toHaveAttribute("data-garage", "signed-out");
    // La respuesta 400 de Supabase Auth (`/auth/v1/token`) aparece en la consola como recurso
    // fallido; se tolera solo esa, y una vez. Ningún otro error.
    const tolerated = (error: { text: string; url: string }) =>
      /status of 400/.test(error.text) && error.url.includes("/auth/v1/token");
    expect(errors.filter(tolerated)).toHaveLength(1);
    expect(errors.filter((error) => !tolerated(error))).toEqual([]);
  });
});

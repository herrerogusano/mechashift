import { expect, test, type Locator, type Page } from "@playwright/test";

import { collectBrowserErrors } from "./utils/console";
import { expectFinishChecked, finishRadio } from "./utils/finishes";
import { diffRatio } from "./utils/pixels";
import { captureWhenSettled, openScene, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import {
  colorEditor,
  colorPicker,
  hexField,
  instrumentWebAudio,
  openColorEditor,
  readAccent,
  readAudioLog,
  readColors,
  soundButton,
  typeHex,
  zoneButton,
} from "./utils/ui";

/**
 * Interfaz de la pantalla principal en escritorio: atajos, paletas,
 * telemetría, sonido, acento y validación del hexadecimal.
 */
const UI_TEST_TIMEOUT = 120_000;
/** Proporción mínima de píxeles que cambian al aplicar una paleta. */
const MIN_PALETTE_DIFF_RATIO = 0.01;

function stateValue(page: Page): Locator {
  return page.getByTestId("telemetry-state");
}

test.describe("interfaz en escritorio", () => {
  test.describe.configure({ timeout: UI_TEST_TIMEOUT });

  test("atajos: 1 elige el coche, 2 la moto, 3–4 no cambian de vehículo, A cambia de acabado, M el sonido y la barra transforma", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const car = page.getByRole("radio", { name: "Coche" });
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await expect(car).toHaveAttribute("aria-checked", "true");

    // 2: la moto (y 1 vuelve al coche).
    const bike = page.getByRole("radio", { name: "Moto" });
    await expect(bike).not.toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("2");
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await expect(bike).toHaveAttribute("aria-checked", "true");
    await expect(scene).toHaveAttribute("data-finish-ready", "true");
    await page.keyboard.press("1");
    await expect(scene).toHaveAttribute("data-vehicle", "car");

    // 3–4: vehículos todavía sin rig, desactivados y anunciados como «Próximamente».
    for (const [key, name] of [
      ["3", "Camión"],
      ["4", "Caza"],
    ] as const) {
      const radio = page.getByRole("radio", { name });
      await expect(radio).toHaveAttribute("aria-disabled", "true");
      await expect(radio).toHaveAccessibleDescription("Próximamente");
      await page.keyboard.press(key);
      await expect(scene).toHaveAttribute("data-vehicle", "car");
      await expect(radio).toHaveAttribute("aria-checked", "false");
      // Playwright no hace clic en un control `aria-disabled`: se despacha el clic directamente.
      await radio.dispatchEvent("click");
      await expect(scene).toHaveAttribute("data-vehicle", "car");
    }
    await page.keyboard.press("1");
    await expect(scene).toHaveAttribute("data-vehicle", "car");
    await expect(car).toHaveAttribute("aria-checked", "true");

    // A: siguiente acabado.
    await page.keyboard.press("a");
    await waitForFinish(scene, "metalico-pulido");
    await expectFinishChecked(page, "metalico-pulido");

    // M: sonido (activar y desactivar).
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("m");
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("M");
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "false");

    // G abre el hangar (donde los demás atajos no actúan) y G vuelve al taller.
    await page.keyboard.press("g");
    await expect(scene).toHaveAttribute("data-view", "hangar");
    await page.keyboard.press("a");
    await expect(scene).toHaveAttribute("data-finish", "metalico-pulido");
    await page.keyboard.press("G");
    await expect(scene).toHaveAttribute("data-view", "workshop");
    await expect(scene).toHaveAttribute("data-finish", "metalico-pulido");

    // Barra espaciadora: transforma y vuelve (con el foco fuera de los controles).
    await page.locator("body").focus();
    await page.keyboard.press("Space");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await page.keyboard.press("Space");
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    expect(errors).toEqual([]);
  });

  test("ningún atajo actúa con el foco en un campo hexadecimal o en un selector de color", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    await openColorEditor(page);
    const colorsBefore = await scene.getAttribute("data-colors");

    for (const field of [hexField(page, "Acento"), colorPicker(page, "Detalles")]) {
      await field.focus();
      for (const key of ["2", "a", "A", "m", "Space", "1"]) await field.press(key);
      await expect(field).toBeFocused();
      await expect(scene).toHaveAttribute("data-finish", "low-poly-plano");
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle");
      await expect(scene).toHaveAttribute("data-sound", "off");
      await expect(scene).toHaveAttribute("data-vehicle", "car");
    }
    // Lo escrito en el campo no es un hexadecimal válido: no se aplica.
    await expect(scene).toHaveAttribute("data-colors", colorsBefore ?? "");
    expect(errors).toEqual([]);
  });

  test("un hexadecimal inválido no se aplica y muestra un error accesible; uno válido sí, en mayúsculas o minúsculas", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    await openColorEditor(page);
    const before = await readColors(scene);
    const field = hexField(page, "Carrocería");

    for (const invalid of ["#E457", "#E4573DFF", "#12345G", ""]) {
      await typeHex(page, "Carrocería", invalid);
      await expect(field, invalid).toHaveAttribute("aria-invalid", "true");
      const alert = colorEditor(page).getByRole("alert");
      await expect(alert).toHaveText(/hexadecimal de 6 dígitos/);
      await expect(field).toHaveAccessibleDescription(/hexadecimal de 6 dígitos/);
      expect(await readColors(scene)).toEqual(before);
    }

    // Sin almohadilla y en minúsculas: se aplica normalizado.
    await typeHex(page, "Carrocería", "1fa34a");
    await expect(field).toHaveAttribute("aria-invalid", "false");
    await expect(colorEditor(page).getByRole("alert")).toHaveCount(0);
    await expect(field).toHaveValue("#1FA34A");
    expect((await readColors(scene))[0]).toBe("#1FA34A");

    // El selector de color también aplica el color y actualiza el campo.
    await colorPicker(page, "Luces").fill("#ff00aa");
    await expect(scene).toHaveAttribute("data-colors", /,#FF00AA$/);
    await expect(hexField(page, "Luces")).toHaveValue("#FF00AA");
    expect(errors).toEqual([]);
  });

  test("una paleta cambia las cuatro zonas a sus valores y la captura del lienzo", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?debug=1", { stableFrames: false });
    const before = await captureWhenSettled(page, scene);
    await openColorEditor(page);
    await page.getByRole("button", { name: "Paleta Bosque" }).click();
    await expect(scene).toHaveAttribute("data-colors", "#2F6B3F,#1D2A22,#D9B36A,#C6FF7A");
    await expect(hexField(page, "Carrocería")).toHaveValue("#2F6B3F");
    await expect(hexField(page, "Detalles")).toHaveValue("#1D2A22");
    await expect(hexField(page, "Acento")).toHaveValue("#D9B36A");
    await expect(hexField(page, "Luces")).toHaveValue("#C6FF7A");
    const after = await captureWhenSettled(page, scene);
    const change = diffRatio(before, after);
    testInfo.annotations.push({ type: "paleta Bosque: diffRatio", description: change.toFixed(4) });
    expect(change).toBeGreaterThan(MIN_PALETTE_DIFF_RATIO);

    // Las ocho paletas tienen nombre accesible y se aplican también durante la transformación.
    for (const name of ["Atardecer", "Medianoche", "Bosque", "Polar", "Lava", "Pista", "Arena", "Ciber"]) {
      await expect(page.getByRole("button", { name: `Paleta ${name}` })).toBeVisible();
    }
    await page.getByRole("button", { name: "Transformar" }).click();
    await expect(scene).toHaveAttribute("data-transform-state", "transforming");
    await page.getByRole("button", { name: "Paleta Ciber" }).click();
    await expect(scene).toHaveAttribute("data-colors", "#0B0E16,#3B4CFF,#FF3DF2,#19F0FF");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    expect(errors).toEqual([]);
  });

  test("la telemetría muestra cada estado y cuenta las transformaciones completas", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const telemetry = page.getByRole("region", { name: "Telemetría" });
    await expect(telemetry).toBeVisible();
    await expect(stateValue(page)).toHaveAttribute("aria-live", "polite");
    await expect(stateValue(page)).toHaveText("Vehículo");
    await expect(page.getByTestId("telemetry-count")).toHaveText("0");
    await expect(page.getByTestId("telemetry-finish")).toHaveText("Low-poly");

    const go = page.getByRole("button", { name: /^(Transformar|Volver)$/ });
    await go.click();
    await expect(stateValue(page)).toHaveText("Transformando");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(stateValue(page)).toHaveText("Robot");
    await expect(page.getByTestId("telemetry-count")).toHaveText("1");

    await go.click();
    await expect(stateValue(page)).toHaveText("Volviendo");
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await expect(stateValue(page)).toHaveText("Vehículo");
    await expect(page.getByTestId("telemetry-count")).toHaveText("1");

    // Una ida interrumpida (se invierte a mitad) no cuenta; la siguiente completa, sí.
    await go.click();
    await expect(scene).toHaveAttribute("data-transform-state", "transforming");
    await go.click();
    await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
    await expect(page.getByTestId("telemetry-count")).toHaveText("1");
    await go.click();
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    await expect(page.getByTestId("telemetry-count")).toHaveText("2");

    // El acabado activo, con su nombre corto.
    await finishRadio(page, "neon").click();
    await expect(page.getByTestId("telemetry-finish")).toHaveText("Neón");
    expect(errors).toEqual([]);
  });

  test.describe("sonido", () => {
    test.beforeEach(async ({ page }) => instrumentWebAudio(page));

    test("desactivado al cargar y sin AudioContext; al activarlo y transformar suena con Web Audio", async ({ page }) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, "/", { stableFrames: false });
      await expect(soundButton(page)).toHaveAttribute("aria-pressed", "false");

      // Sin activar: ni contexto ni nodos, tampoco al transformar ni al cambiar de acabado.
      await page.getByRole("button", { name: "Transformar" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      await finishRadio(page, "comic").click();
      expect(await readAudioLog(page)).toEqual({ contexts: 0, states: [], sources: 0, started: 0 });

      // Activado: un contexto en marcha y nodos programados para la vuelta, la ida y el acabado.
      await soundButton(page).click();
      await expect(soundButton(page)).toHaveAttribute("aria-pressed", "true");
      await expect.poll(async () => (await readAudioLog(page)).states).toEqual(["running"]);
      await page.getByRole("button", { name: "Volver" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
      const afterRevert = await readAudioLog(page);
      expect(afterRevert.started).toBeGreaterThan(0);
      await page.getByRole("button", { name: "Transformar" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
      const afterTransform = await readAudioLog(page);
      expect(afterTransform.started).toBeGreaterThan(afterRevert.started + 10);
      await finishRadio(page, "neon").click();
      await expect.poll(async () => (await readAudioLog(page)).started).toBeGreaterThan(afterTransform.started);
      expect((await readAudioLog(page)).contexts).toBe(1);

      // Desactivado: el contexto se suspende y no se programan más sonidos.
      await soundButton(page).click();
      await expect(soundButton(page)).toHaveAttribute("aria-pressed", "false");
      await expect.poll(async () => (await readAudioLog(page)).states).toEqual(["suspended"]);
      const silent = (await readAudioLog(page)).started;
      await page.getByRole("button", { name: "Volver" }).click();
      await expect(scene).toHaveAttribute("data-transform-state", "vehicle", { timeout: STATE_TIMEOUT });
      expect((await readAudioLog(page)).started).toBe(silent);
      expect(errors).toEqual([]);
    });
  });

  test("el acento de la interfaz sigue al acabado activo", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const go = page.getByRole("button", { name: "Transformar" });
    const expected: [string, string][] = [
      ["low-poly-plano", "#E4573D"],
      ["metalico-pulido", "#0F3FBF"],
      ["comic", "#FFD23F"],
      ["neon", "#19F0FF"],
      ["juguete", "#FF4757"],
      ["industrial", "#C8781E"],
      ["infernal", "#FF5A1A"],
    ];
    let previous = "";
    for (const [id, accent] of expected) {
      if (id !== "low-poly-plano") {
        await page.keyboard.press("a");
        await expect(scene).toHaveAttribute("data-finish", id);
      }
      await expect.poll(() => readAccent(scene)).toBe(accent);
      expect(accent).not.toBe(previous);
      previous = accent;
      // El botón Transformar se pinta con el acento (tras su transición de color).
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(accent.slice(i, i + 2), 16));
      await expect
        .poll(() => go.evaluate((node) => getComputedStyle(node).backgroundColor))
        .toBe(`rgb(${r}, ${g}, ${b})`);
    }
    expect(errors).toEqual([]);
  });

  test("con el editor abierto, cerrar con el botón devuelve el foco a la zona", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await openScene(page, "/", { stableFrames: false });
    await zoneButton(page, "Acento").click();
    await expect(colorEditor(page)).toBeVisible();
    await expect(colorPicker(page, "Acento")).toBeFocused();
    await page.getByRole("button", { name: "Cerrar colores" }).click();
    await expect(colorEditor(page)).toHaveCount(0);
    await expect(zoneButton(page, "Acento")).toBeFocused();
    // Un clic en la escena también lo cierra.
    await zoneButton(page, "Luces").click();
    await expect(colorEditor(page)).toBeVisible();
    await page.mouse.click(400, 200);
    await expect(colorEditor(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

import { expect, test, type Locator, type Page } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import { expectFinishChecked, finishGroup, finishRadio, type FinishId } from "./utils/finishes";
import { openScene, STATE_TIMEOUT, waitForFinish } from "./utils/transform";
import { productionDetails } from "./utils/production";
import {
  colorEditor,
  controlSheet,
  layoutOf,
  openColorEditor,
  sheetChip,
  showFinishOptions,
  soundButton,
  zoneButton,
} from "./utils/ui";

/**
 * Accesibilidad de la pantalla principal (proyectos «escritorio» y «movil»):
 * axe sin violaciones serias ni críticas en vehículo y robot con tres
 * acabados, nombres accesibles y navegación completa por teclado con foco
 * visible.
 */
const A11Y_TEST_TIMEOUT = 180_000;
/** Tabulaciones máximas para recorrer la página entera. */
const MAX_TABS = 40;

async function expectNoBlockingViolations(page: Page, label: string): Promise<void> {
  expect(await blockingViolations(page), label).toEqual([]);
}

async function toState(page: Page, scene: Locator, name: "Transformar" | "Volver", state: "robot" | "vehicle") {
  await page.getByRole("button", { name }).click();
  await expect(scene).toHaveAttribute("data-transform-state", state, { timeout: STATE_TIMEOUT });
}

async function pickFinish(page: Page, scene: Locator, id: FinishId): Promise<void> {
  await showFinishOptions(page);
  await finishRadio(page, id).click();
  await waitForFinish(scene, id);
  await expectFinishChecked(page, id);
}

interface FocusStop {
  readonly label: string;
  readonly focusVisible: boolean;
  readonly outline: string;
}

/** Describe el elemento enfocado: rol o etiqueta, nombre y si muestra el foco. */
async function focusedStop(page: Page): Promise<FocusStop> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement) || element === document.body) {
      return { label: "body", focusVisible: false, outline: "" };
    }
    const style = getComputedStyle(element);
    const role = element.getAttribute("role") ?? element.tagName.toLowerCase();
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
    return {
      label: `${role}:${name}`,
      focusVisible: element.matches(":focus-visible"),
      outline: `${style.outlineStyle} ${style.outlineWidth}`,
    };
  });
}

test.describe("accesibilidad de la pantalla principal", () => {
  test.describe.configure({ timeout: A11Y_TEST_TIMEOUT });

  test("axe sin violaciones serias ni críticas en vehículo y robot con tres acabados y con el editor de colores", productionDetails(), async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    await expect(page.getByRole("heading", { level: 1, name: "MechaShift" })).toBeVisible();
    await expect(page.getByRole("img", { name: /coche low-poly que se transforma en robot/ })).toBeVisible();
    if ((await layoutOf(page)) === "full") await expect(finishGroup(page)).toHaveAccessibleName("Acabado");

    // Low-poly plano: vehículo, editor de colores abierto y robot.
    await expectNoBlockingViolations(page, "low-poly · vehículo");
    await openColorEditor(page);
    await expectNoBlockingViolations(page, "low-poly · editor de colores");
    await page.keyboard.press("Escape");
    await expect(colorEditor(page)).toHaveCount(0);
    await toState(page, scene, "Transformar", "robot");
    await expect(page.getByRole("status")).toHaveText("Robot");
    await expectNoBlockingViolations(page, "low-poly · robot");

    // Neón: robot y vehículo.
    await pickFinish(page, scene, "neon");
    await expectNoBlockingViolations(page, "neón · robot");
    await toState(page, scene, "Volver", "vehicle");
    await expectNoBlockingViolations(page, "neón · vehículo");

    // Juguete: vehículo y robot.
    await pickFinish(page, scene, "juguete");
    await expectNoBlockingViolations(page, "juguete · vehículo");
    await toState(page, scene, "Transformar", "robot");
    await expectNoBlockingViolations(page, "juguete · robot");
    expect(errors).toEqual([]);
  });

  test("axe sin violaciones serias ni críticas con la moto en vehículo y en robot", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/?vehicle=bike", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-vehicle", "bike");
    await expect(page.getByRole("radio", { name: "Moto" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("img", { name: /una moto low-poly que se transforma en robot/ })).toBeVisible();
    await expectNoBlockingViolations(page, "moto · vehículo");
    await toState(page, scene, "Transformar", "robot");
    await expectNoBlockingViolations(page, "moto · robot");
    await toState(page, scene, "Volver", "vehicle");
    expect(errors).toEqual([]);
  });

  for (const [id, name, phrase] of [
    ["truck", "Camión", "un camión"],
    ["jet", "Caza", "un caza"],
  ] as const) {
    test(`axe sin violaciones serias ni críticas con el ${name.toLowerCase()} en vehículo y en robot, y el selector sin «Pronto»`, async ({
      page,
    }) => {
      const errors = collectBrowserErrors(page);
      const scene = await openScene(page, `/?vehicle=${id}`, { stableFrames: false });
      await expect(scene).toHaveAttribute("data-vehicle", id);
      await expect(page.getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
      await expect(page.getByRole("img", { name: new RegExp(`${phrase} low-poly que se transforma en robot`) })).toBeVisible();
      // Los cuatro vehículos están disponibles: ninguno anuncia «Pronto» ni «Próximamente».
      const selector = page.getByRole("radiogroup", { name: "Vehículo" });
      await expect(selector).not.toContainText("Pronto");
      await expect(selector.locator('[aria-disabled="true"]')).toHaveCount(0);
      await expectNoBlockingViolations(page, `${id} · vehículo`);
      await toState(page, scene, "Transformar", "robot");
      await expectNoBlockingViolations(page, `${id} · robot`);
      await toState(page, scene, "Volver", "vehicle");
      expect(errors).toEqual([]);
    });
  }

  test("todos los botones y opciones tienen nombre accesible", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await openScene(page, "/", { stableFrames: false });
    await openColorEditor(page);
    // Solo los controles visibles: los ocultos con `display: none` (el menú ☰ en escritorio, la
    // navegación plegada en móvil) no están en el árbol de accesibilidad y su nombre calculado es "".
    const controls = page.locator('button, [role="radio"], input').filter({ visible: true });
    const count = await controls.count();
    expect(count).toBeGreaterThan(25);
    const menu = page.getByRole("button", { name: "Menú" });
    const nav = page.getByRole("navigation", { name: "Secciones" });
    if (await menu.isVisible()) {
      // En móvil, también las entradas del menú cuando se despliega.
      await page.keyboard.press("Escape");
      await menu.click();
      for (const name of ["Taller", "Hangar", "Entrar"]) await expect(nav.getByRole("button", { name })).toBeVisible();
      await menu.click();
      await openColorEditor(page);
    } else {
      for (const name of ["Taller", "Hangar", "Entrar"]) await expect(nav.getByRole("button", { name })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Guardar en el hangar" })).toBeVisible();
    for (let i = 0; i < count; i += 1) {
      await expect(controls.nth(i)).toHaveAccessibleName(/\S/);
    }
    expect(errors).toEqual([]);
  });

  test("se recorre y se maneja entera con el teclado, con el foco visible", async ({ page }, testInfo) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });

    // Recorrido con Tab desde el principio de la página.
    await page.locator("body").focus();
    const stops: FocusStop[] = [];
    for (let i = 0; i < MAX_TABS; i += 1) {
      await page.keyboard.press("Tab");
      const stop = await focusedStop(page);
      // Tras el último control el foco sale del documento (o vuelve al primero): fin del recorrido.
      if (stop.label === "body" || stops.some((s) => s.label === stop.label)) break;
      stops.push(stop);
    }
    testInfo.annotations.push({ type: "orden del foco", description: stops.map((s) => s.label).join(" → ") });
    const labels = stops.map((s) => s.label);
    const compact = (await layoutOf(page)) === "compact";
    expect(labels).toEqual(
      expect.arrayContaining(
        compact
          ? // Móvil: acabado y colores, en la hoja que abren sus accesos de la barra compacta.
            [
              expect.stringMatching(/^button:Sonido/),
              expect.stringMatching(/^radio:\d?Coche/),
              "button:Acabado: Low-poly plano",
              "button:Colores",
              "button:Transformar",
            ]
          : [
              expect.stringMatching(/^button:Sonido/),
              expect.stringMatching(/^radio:\d?Coche/),
              "radio:Low-poly plano",
              expect.stringMatching(/^button:Carrocería/),
              expect.stringMatching(/^button:Luces/),
              "button:Transformar",
            ],
      ),
    );
    // Una sola parada por grupo de opciones (las flechas recorren el grupo).
    expect(labels.filter((l) => l.startsWith("radio:"))).toHaveLength(compact ? 1 : 2);
    for (const stop of stops) {
      expect(stop.focusVisible, `${stop.label} con :focus-visible`).toBe(true);
      expect(stop.outline, `${stop.label} con contorno de foco`).not.toMatch(/^none/);
    }

    // Flechas en el grupo de acabados: eligen el siguiente. En móvil, Intro en el acceso del
    // acabado abre la hoja con el foco en la opción marcada, y Escape la cierra y devuelve el foco.
    if (compact) {
      await sheetChip(page, "finish").focus();
      await page.keyboard.press("Enter");
      await expect(controlSheet(page)).toBeVisible();
      await expect(finishRadio(page, "low-poly-plano")).toBeFocused();
    } else {
      await finishRadio(page, "low-poly-plano").focus();
    }
    await page.keyboard.press("ArrowRight");
    await waitForFinish(scene, "metalico-pulido");
    await expect(finishRadio(page, "metalico-pulido")).toBeFocused();
    if (compact) {
      await page.keyboard.press("Escape");
      await expect(controlSheet(page)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Acabado: Metálico pulido" })).toBeFocused();
    }

    // Flechas en el grupo de vehículos: recorren moto, camión y caza y vuelven al coche.
    await page.getByRole("radio", { name: "Coche" }).focus();
    for (const [id, name] of [
      ["bike", "Moto"],
      ["truck", "Camión"],
      ["jet", "Caza"],
      ["car", "Coche"],
    ] as const) {
      await page.keyboard.press("ArrowDown");
      await expect(scene).toHaveAttribute("data-vehicle", id);
      await expect(page.getByRole("radio", { name })).toBeFocused();
    }

    // Intro en una zona (en móvil, en «Colores») abre el editor; Escape lo cierra y devuelve el foco.
    const colorsOrigin = compact ? sheetChip(page, "colors") : zoneButton(page, "Detalles");
    await colorsOrigin.focus();
    await page.keyboard.press("Enter");
    await expect(colorEditor(page)).toBeVisible();
    await expect(page.getByLabel(compact ? "Color de Carrocería" : "Color de Detalles", { exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(colorEditor(page)).toHaveCount(0);
    await expect(colorsOrigin).toBeFocused();

    // Intro en Sonido lo activa; Intro en Transformar transforma.
    await soundButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(soundButton(page)).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Transformar" }).focus();
    await page.keyboard.press("Enter");
    await expect(scene).toHaveAttribute("data-transform-state", "robot", { timeout: STATE_TIMEOUT });
    expect(errors).toEqual([]);
  });
});

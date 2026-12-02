import { expect, test } from "@playwright/test";

import { blockingViolations } from "./utils/a11y";
import { collectBrowserErrors } from "./utils/console";
import {
  authDialog,
  clickNav,
  focusedLabel,
  focusInside,
  hangar,
  HAS_SUPABASE,
  openHangarWithKey,
  unavailableDialog,
} from "./utils/garage";
import { openScene } from "./utils/transform";
import { expectInViewport, hasHorizontalScroll, soundButton } from "./utils/ui";

/**
 * Hangar e inicio de sesión sin sesión iniciada (proyectos «escritorio» y
 * «movil»). No necesitan usuario de prueba, así que se ejecutan siempre,
 * también en el CI:
 *
 * - sin variables de Supabase (CI): Entrar y Guardar muestran el aviso de
 *   hangar no disponible y el hangar lo explica;
 * - con variables: Guardar sin sesión abre «Entra en tu hangar» y el
 *   formulario valida en el cliente.
 *
 * En los dos casos: axe del hangar vacío y de la ventana, foco atrapado en la
 * ventana y retorno del foco al cerrarla.
 */
const TEST_TIMEOUT = 120_000;

test.describe("hangar e inicio de sesión sin sesión", () => {
  test.describe.configure({ timeout: TEST_TIMEOUT });

  test("el estado del hangar corresponde a la configuración del entorno", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    await expect(scene).toHaveAttribute("data-garage", HAS_SUPABASE ? "signed-out" : "unavailable");
    await expect(scene).toHaveAttribute("data-view", "workshop");
    expect(errors).toEqual([]);
  });

  test("sin Supabase, Entrar y Guardar muestran el aviso de hangar no disponible", async ({ page }) => {
    test.skip(HAS_SUPABASE, "Con variables de Supabase el hangar está disponible: este caso es el del CI.");
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });

    // Entrar.
    await clickNav(page, "Entrar");
    const notice = unavailableDialog(page);
    await expect(notice).toBeVisible();
    await expect(notice).toHaveAccessibleName("Hangar no disponible");
    await expect(notice.getByRole("alert")).toContainText("no está disponible");
    await expectInViewport(page, notice);
    await notice.getByRole("button", { name: "Entendido" }).click();
    await expect(notice).toHaveCount(0);

    // Guardar.
    const save = page.getByRole("button", { name: "Guardar en el hangar" });
    await save.click();
    await expect(notice).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);
    await expect(save).toBeFocused();

    // El hangar lo explica y muestra los 20 huecos libres.
    await openHangarWithKey(page);
    await expect(hangar(page)).toContainText("no está disponible");
    await expect(page.getByTestId("hangar-count")).toContainText("0 de 20 huecos ocupados");
    await expect(hangar(page).getByRole("listitem")).toHaveCount(20);
    await expect(scene).toHaveAttribute("data-garage", "unavailable");
    expect(errors).toEqual([]);
  });

  test("con Supabase y sin sesión, Guardar abre «Entra en tu hangar» y el formulario valida en español", async ({
    page,
  }) => {
    test.skip(!HAS_SUPABASE, "Sin variables de Supabase el formulario no existe (se muestra el aviso).");
    const errors = collectBrowserErrors(page);
    await openScene(page, "/", { stableFrames: false });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/auth/v1/")) requests.push(request.url());
    });

    await page.getByRole("button", { name: "Guardar en el hangar" }).click();
    const dialog = authDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleName("Entra en tu hangar");
    await expect(dialog).toContainText("Para guardar este vehículo");
    await expect(dialog).toContainText("Sin cuenta puedes jugar con todo");
    await expect(dialog.getByLabel("Correo electrónico")).toBeFocused();

    // Pestañas con flechas.
    const signInTab = dialog.getByRole("tab", { name: "Entrar" });
    const signUpTab = dialog.getByRole("tab", { name: "Crear cuenta" });
    await expect(signInTab).toHaveAttribute("aria-selected", "true");
    await signInTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(signUpTab).toBeFocused();
    await expect(signUpTab).toHaveAttribute("aria-selected", "true");

    // Validación en el cliente, sin llamadas a Supabase.
    await dialog.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await expect(dialog).toContainText("Escribe tu correo electrónico.");
    await dialog.getByLabel("Correo electrónico").fill("piloto.núñez@ejemplo");
    await dialog.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await expect(dialog).toContainText("Escribe un correo electrónico válido");
    await dialog.getByLabel("Correo electrónico").fill("piloto.nunez@ejemplo.es");
    await dialog.getByLabel("Contraseña").fill("12345");
    await dialog.getByRole("button", { name: "Crear cuenta", exact: true }).click();
    await expect(dialog).toContainText("La contraseña debe tener al menos 6 caracteres.");
    await expect(dialog.getByLabel("Contraseña")).toHaveAttribute("aria-invalid", "true");
    await expect(dialog.getByLabel("Contraseña")).toBeFocused();
    expect(requests).toEqual([]);

    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Guardar en el hangar" })).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("axe sin violaciones serias ni críticas en el hangar vacío y en la ventana de entrada", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    await openScene(page, "/", { stableFrames: false });

    await openHangarWithKey(page);
    await expect(hangar(page).getByRole("listitem")).toHaveCount(20);
    expect(await blockingViolations(page), "hangar vacío").toEqual([]);
    await page.keyboard.press("g");
    await expect(hangar(page)).toHaveCount(0);

    await clickNav(page, "Entrar");
    const dialog = HAS_SUPABASE ? authDialog(page) : unavailableDialog(page);
    await expect(dialog).toBeVisible();
    expect(await blockingViolations(page), HAS_SUPABASE ? "inicio de sesión" : "aviso de hangar no disponible").toEqual(
      [],
    );
    if (HAS_SUPABASE) {
      await dialog.getByRole("tab", { name: "Crear cuenta" }).click();
      await dialog.getByRole("button", { name: "Crear cuenta", exact: true }).click();
      await expect(dialog).toContainText("Escribe tu correo electrónico.");
      expect(await blockingViolations(page), "crear cuenta con errores").toEqual([]);
    }
    expect(errors).toEqual([]);
  });

  test("teclado: la ventana atrapa el foco, Escape la cierra y el foco vuelve a quien la abrió", async ({ page }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    const menu = page.getByRole("button", { name: "Menú" });
    const mobile = await menu.isVisible();

    // Abrir con el teclado desde la navegación.
    let opener;
    if (mobile) {
      await menu.focus();
      await page.keyboard.press("Enter");
      opener = page.getByRole("navigation", { name: "Secciones" }).getByRole("button", { name: "Entrar" });
      await expect(opener).toBeVisible();
      // Escape cierra el menú y devuelve el foco al botón ☰.
      await page.keyboard.press("Escape");
      await expect(opener).toBeHidden();
      await expect(menu).toBeFocused();
      await page.keyboard.press("Enter");
    } else {
      opener = page.getByRole("navigation", { name: "Secciones" }).getByRole("button", { name: "Entrar" });
    }
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = HAS_SUPABASE ? authDialog(page) : unavailableDialog(page);
    await expect(dialog).toBeVisible();
    expect(await focusInside(dialog)).toBe(true);

    // Tab y Mayús+Tab dan la vuelta sin salir de la ventana.
    const seen = new Set<string>();
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      expect(await focusInside(dialog), `Tab ${i + 1}`).toBe(true);
      seen.add(await focusedLabel(page));
    }
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press("Shift+Tab");
      expect(await focusInside(dialog), `Mayús+Tab ${i + 1}`).toBe(true);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);

    // Los atajos no actúan detrás de la ventana.
    await page.keyboard.press("g");
    await expect(scene).toHaveAttribute("data-view", "workshop");

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    if (mobile) await expect(menu).toBeFocused();
    else await expect(opener).toBeFocused();

    // G abre el hangar y lleva el foco a su título; G vuelve al taller y el foco a Transformar.
    await page.locator("body").focus();
    await page.keyboard.press("g");
    await expect(page.getByRole("heading", { level: 2, name: "Hangar" })).toBeFocused();
    await expect(scene).toHaveAttribute("data-view", "hangar");
    await page.keyboard.press("g");
    await expect(scene).toHaveAttribute("data-view", "workshop");
    await expect(page.getByRole("button", { name: "Transformar" })).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("navegación de la cabecera: Taller, Hangar y Entrar, con el sonido a la vista también en móvil", async ({
    page,
  }) => {
    const errors = collectBrowserErrors(page);
    const scene = await openScene(page, "/", { stableFrames: false });
    await expect(soundButton(page)).toBeVisible();
    await expectInViewport(page, soundButton(page));

    await clickNav(page, "Hangar");
    await expect(scene).toHaveAttribute("data-view", "hangar");
    const nav = page.getByRole("navigation", { name: "Secciones" });
    const menu = page.getByRole("button", { name: "Menú" });
    if (await menu.isVisible()) {
      // En móvil el menú se cierra al elegir y vuelve a abrirse con la vista marcada.
      await expect(nav).toBeHidden();
      await menu.click();
    }
    await expect(nav.getByRole("button", { name: "Hangar" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("button", { name: "Entrar" })).toBeVisible();
    await expectInViewport(page, nav);
    expect(await hasHorizontalScroll(page)).toBe(false);
    await nav.getByRole("button", { name: "Taller" }).click();
    await expect(scene).toHaveAttribute("data-view", "workshop");
    await expect(page.getByRole("button", { name: "Transformar" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Utilidades de las E2E del hangar. Los textos y nombres se duplican a
 * propósito: la prueba comprueba la interfaz, no importa la aplicación.
 */

/** `true` si el proceso tiene la configuración pública de Supabase (y, por tanto, el build la incluye). */
export const HAS_SUPABASE = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim(),
);

const SESSION_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "E2E_USER_EMAIL",
  "E2E_USER_PASSWORD",
] as const;

/** Variables que faltan para las pruebas con sesión (solo nombres). */
export const MISSING_SESSION_VARS = SESSION_VARS.filter((name) => !process.env[name]?.trim());

export const SESSION_SKIP_MESSAGE =
  `E2E con sesión OMITIDAS: faltan las variables ${MISSING_SESSION_VARS.join(", ")}. ` +
  "No se ha comprobado el hangar contra el proyecto real.";

/** Prefijo de los vehículos que crean las E2E (se borran al terminar). */
export const E2E_PREFIX = "E2E ";

export function e2eCredentials(): { email: string; password: string } {
  return { email: process.env.E2E_USER_EMAIL ?? "", password: process.env.E2E_USER_PASSWORD ?? "" };
}

/** Cliente de Node con la sesión del usuario de las E2E, para preparar y limpiar datos. */
export async function e2eDataClient(): Promise<SupabaseClient> {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  const { error } = await client.auth.signInWithPassword(e2eCredentials());
  if (error) throw new Error(`No se ha podido entrar con el usuario de las E2E: ${error.message}`);
  return client;
}

/** Borra los vehículos de prueba (prefijo `E2E `) del usuario de las E2E. */
export async function removeE2EVehicles(client: SupabaseClient): Promise<void> {
  const { error } = await client.from("garage_vehicles").delete().like("name", `${E2E_PREFIX}%`);
  if (error) throw new Error(`Limpieza fallida: ${error.message}`);
}

export async function countVehicles(client: SupabaseClient): Promise<number> {
  const { count, error } = await client.from("garage_vehicles").select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Pulsa una entrada de la navegación (en móvil, dentro del menú ☰). */
export async function clickNav(page: Page, name: string | RegExp): Promise<void> {
  const menu = page.getByRole("button", { name: "Menú" });
  if (await menu.isVisible()) {
    if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  }
  await page.getByRole("navigation", { name: "Secciones" }).getByRole("button", { name }).click();
}

export function authDialog(page: Page): Locator {
  return page.getByTestId("auth-dialog");
}

export function unavailableDialog(page: Page): Locator {
  return page.getByTestId("garage-unavailable");
}

export function hangar(page: Page): Locator {
  return page.getByTestId("hangar");
}

/** Inicia sesión desde la navegación con el usuario de las E2E. */
export async function signInThroughUI(page: Page, scene: Locator): Promise<void> {
  await clickNav(page, "Entrar");
  const dialog = authDialog(page);
  await expect(dialog).toBeVisible();
  const { email, password } = e2eCredentials();
  await dialog.getByLabel("Correo electrónico").fill(email);
  await dialog.getByLabel("Contraseña").fill(password);
  await dialog.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(scene).toHaveAttribute("data-garage", "signed-in");
  await expect(dialog).toHaveCount(0);
}

/** Sale de la cuenta desde la navegación. */
export async function signOutThroughUI(page: Page, scene: Locator): Promise<void> {
  await clickNav(page, /^Salir/);
  await expect(scene).toHaveAttribute("data-garage", "signed-out");
}

/** Abre el hangar con la tecla G y espera al panel. */
export async function openHangarWithKey(page: Page): Promise<Locator> {
  await page.keyboard.press("g");
  const panel = hangar(page);
  await expect(panel).toBeVisible();
  return panel;
}

/** Tarjeta del hangar con un nombre dado. */
export function hangarCard(page: Page, name: string): Locator {
  return hangar(page).getByRole("article", { name });
}

/** Describe el elemento enfocado (rol o etiqueta y nombre). */
export async function focusedLabel(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement) || element === document.body) return "body";
    const role = element.getAttribute("role") ?? element.tagName.toLowerCase();
    const name = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
    return `${role}:${name}`;
  });
}

/** `true` si el foco está dentro del diálogo indicado. */
export async function focusInside(dialog: Locator): Promise<boolean> {
  return dialog.evaluate((node) => node.contains(document.activeElement));
}

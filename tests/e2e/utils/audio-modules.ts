import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";
import ts from "typescript";

/**
 * Sirve los módulos de `src` transpilados con TypeScript en un origen propio
 * (`http://audio.local`), para usar en Chromium el código de audio de la
 * aplicación (voces, mezcla, paletas) sin la aplicación: así se pueden grabar
 * sucesos sueltos con `OfflineAudioContext`. Lo mismo que hace
 * `scripts/render-audio.mts`.
 */
export const AUDIO_ORIGIN = "http://audio.local";

function resolveSpecifier(specifier: string, from: string): string {
  const base = specifier.startsWith("@/") ? `/src/${specifier.slice(2)}` : new URL(specifier, `${AUDIO_ORIGIN}/${from}`).pathname;
  return /\.[cm]?[jt]sx?$/.test(base) ? base : `${base}.ts`;
}

function transpile(root: string, path: string): string {
  const source = readFileSync(join(root, path), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, isolatedModules: true },
    fileName: path,
  });
  return outputText.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])([^"']+)\2/g, (_match, head: string, quote: string, specifier: string) => {
    if (!specifier.startsWith("@/") && !specifier.startsWith(".")) throw new Error(`Importación no admitida en ${path}: ${specifier}`);
    return `${head}${quote}${resolveSpecifier(specifier, path)}${quote}`;
  });
}

/** Prepara la página: sirve `src` desde `root` (la raíz del proyecto) y abre una página vacía de ese origen. */
export async function openAudioModules(page: Page, root: string = process.cwd()): Promise<void> {
  await page.route(`${AUDIO_ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") {
      await route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>audio</title>" });
      return;
    }
    // `src` y las utilidades de medida de las pruebas (sin dependencias).
    if (!pathname.startsWith("/src/") && pathname !== "/tests/e2e/utils/tonality.ts") {
      await route.fulfill({ status: 404, body: "" });
      return;
    }
    await route.fulfill({ contentType: "text/javascript", body: transpile(root, pathname.slice(1)) });
  });
  await page.goto(`${AUDIO_ORIGIN}/`);
}

# Tarea 00 · Proyecto base

Rama: `tarea/00-proyecto-base` (desde `main`).

## Objetivo

Dejar un proyecto Next.js listo para construir MechaShift encima: dependencias del stack, scripts de calidad, CI en GitHub Actions y una sonda que demuestre que una escena WebGL **animada** se renderiza en Chromium sin interfaz (SwiftShader), en local y en el CI.

La sonda responde a una incógnita que condiciona todas las pruebas G5 posteriores: si Playwright puede capturar un lienzo de `three` que cambia con el tiempo. Se comprueba ahora, antes de construir encima.

## Alcance

1. Proyecto Next.js en la raíz del repositorio, última versión estable, con App Router, TypeScript en modo estricto, Tailwind CSS y ESLint (configuración plana). Gestor de paquetes: npm, con `package-lock.json` versionado. Versión de Node fijada en `engines` y en `.nvmrc` (Node 24 LTS o la LTS activa).
2. Dependencias del stack instaladas en sus últimas versiones estables compatibles entre sí: `three`, `@react-three/fiber`, `@react-three/drei`, `gsap`, `@supabase/supabase-js`, `@supabase/ssr`. De desarrollo: `vitest`, `@playwright/test`, `@axe-core/playwright`, `@types/three`.
3. Scripts en `package.json`:
   - `typecheck`: `tsc --noEmit`.
   - `lint`: ESLint sobre todo el proyecto con `--max-warnings=0`.
   - `test`: Vitest en modo de una sola ejecución.
   - `build`: `next build`.
   - `e2e`: Playwright. Usa `BASE_URL` si está definida; si no, arranca el servidor de producción local (`next build` + `next start`) mediante `webServer`.
4. Configuración de Playwright con dos proyectos: escritorio (Chromium) y móvil emulado (perfil de un teléfono con Chromium). Chromium se lanza con WebGL por software habilitado de forma explícita (SwiftShader mediante ANGLE). Los argumentos se definen en un único sitio y se documentan en un comentario.
5. Página principal provisional (`/`) en español con:
   - Un título accesible «MechaShift» y un texto breve que indique que es una versión inicial.
   - Un lienzo de `@react-three/fiber` a pantalla completa con una escena mínima: un objeto low-poly iluminado con luz direccional que proyecta sombra sobre un suelo, y una animación continua (por ejemplo, rotación) impulsada por el bucle de render.
   - Un contenedor con `data-testid="scene"` y un atributo `data-webgl` con valor `ready` cuando el lienzo ha creado el contexto WebGL y ha renderizado al menos un fotograma, o `unsupported` si no hay WebGL (con un mensaje visible en español en ese caso).
   - En la escena no se usa `Math.random()` para nada que afecte a las pruebas.
6. Prueba unitaria mínima de Vitest sobre lógica pura real de la sonda (por ejemplo, la función que calcula la rotación a partir del tiempo), no un `expect(true)`.
7. Prueba E2E `tests/e2e/webgl-probe.spec.ts` que, en los dos proyectos de Playwright:
   - Carga `/`, espera `data-webgl="ready"` y comprueba que el contexto WebGL existe (por ejemplo, leyendo el renderizador o `getContext` sobre el lienzo).
   - Lee los píxeles del lienzo y comprueba que **no** es un color uniforme (el lienzo no está vacío ni sin borrar).
   - Toma dos capturas del lienzo separadas en el tiempo y comprueba que difieren por encima de un umbral de píxeles definido como constante con nombre. Esto demuestra que la animación real se ve, no solo una pose fija.
   - Comprueba que no hay errores en la consola del navegador ni excepciones de página.
   - La utilidad de comparación de capturas queda en un módulo reutilizable (`tests/e2e/utils/`) para las tareas siguientes.
8. CI en `.github/workflows/ci.yml`, en `push` y `pull_request`:
   - Trabajo de calidad: `npm ci`, `typecheck`, `lint`, `test`, `build`.
   - Trabajo E2E: instala Chromium de Playwright con sus dependencias y ejecuta `npm run e2e`; sube el informe de Playwright como artefacto si falla.
   - Trabajo de secretos: gitleaks sobre **todo el historial** (`fetch-depth: 0`) con `--redact`. Se usa el binario de gitleaks en versión fijada (no la acción con licencia).
   - Versiones de las acciones fijadas a una versión mayor concreta. Permisos del `GITHUB_TOKEN` mínimos (`contents: read`).
   - Sin secretos ni variables de entorno de Supabase: esta tarea no los necesita.
9. `.env.example` con los nombres `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y valores vacíos.
10. README mínimo en español: qué es, requisitos (Node), instalación y los cinco scripts. El README completo es de la tarea 6.
11. `docs/agents/LOG.md` no lo toca Develop: lo mantiene el orquestador.

## Archivos previstos

`package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `postcss.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`, `src/components/probe/*`, `src/lib/probe/*` (lógica pura y su prueba), `tests/e2e/webgl-probe.spec.ts`, `tests/e2e/utils/*`, `.github/workflows/ci.yml`, `.env.example`, `README.md`. Ajustes en `.gitignore` si hacen falta (sin dejar de ignorar `.env*`).

## Criterios de aceptación

- **CA1** — `npm ci` en un clon limpio instala sin errores y `npm run typecheck`, `npm run lint` y `npm run build` terminan con código 0 (lint con 0 avisos).
- **CA2** — `npm test` ejecuta al menos una prueba de lógica pura de `src/lib/probe/` y termina en verde.
- **CA3** — `npm run e2e` en local pasa en los dos proyectos (escritorio y móvil emulado): `data-webgl="ready"`, lienzo no uniforme, dos capturas separadas en el tiempo que difieren por encima del umbral y consola sin errores.
- **CA4** — La sonda es capaz de fallar. Sobre una copia temporal del proyecto (no sobre el repositorio), se comprueba y se documenta en el informe que: (a) con WebGL desactivado en Chromium (por ejemplo, `--disable-webgl` o sin los argumentos de SwiftShader) la prueba falla; (b) con la animación detenida, la comprobación de diferencia entre capturas falla.
- **CA5** — `.github/workflows/ci.yml` define los trabajos de calidad, E2E y gitleaks descritos en el alcance; gitleaks usa `fetch-depth: 0`; los permisos son `contents: read`. El CI de la rama termina en verde en GitHub (lo comprueba el orquestador tras el push; Testing lo revisa con `gh run list --branch tarea/00-proyecto-base` si ya existe la ejecución).
- **CA6** — `git check-ignore .env.local` lo ignora, `.env.example` solo contiene nombres con valores vacíos y la búsqueda de G6 sobre el repositorio y sobre `.next/static` tras el build no devuelve nada.
- **CA7** — La página `/` muestra el título «MechaShift» y no tiene violaciones `serious` ni `critical` de axe (prueba E2E con `@axe-core/playwright`).
- **CA8** — Las dependencias del alcance (punto 2) figuran en `package.json` con versiones concretas resueltas en `package-lock.json`, y `npm ls three @react-three/fiber @react-three/drei gsap @supabase/ssr` no muestra errores de dependencias.

## Directrices de Testing que aplican

- G1, G2, G3: sí.
- G4: sí, reducida a la lógica pura de la sonda (aún no hay rigs, ritmo ni hangar).
- G5: solo la parte de WebGL por software, consola sin errores, perfil móvil y diferencia de píxeles entre capturas. Lo relativo a vehículos, acabados y colores es `N/A` en esta tarea.
- G6: sí.
- G7: `N/A` (sin Supabase todavía).
- G8: solo axe sobre `/` (CA7). Hangar, inicio de sesión y movimiento reducido son `N/A`.
- G9: sí.
- G10: sí.

## Notas técnicas para Develop

- **Lección de la fase de diseño:** en three r186, `OutlineEffect` lee `autoClear` sin inicializarlo y deja el lienzo sin borrar entre fotogramas; hay que fijar `effect.autoClear = true`. No se usa en esta tarea, pero explica por qué la sonda exige comprobar una **animación real** (dos fotogramas distintos y lienzo no uniforme) y no una sola pose.
- Para leer píxeles del lienzo de forma fiable conviene `gl={{ preserveDrawingBuffer: true }}` en la sonda, o capturar con `locator.screenshot()`. Documentar la elección.
- En Windows (entorno local) y en Linux (CI) los argumentos de SwiftShader pueden diferir; si es así, se explica en el comentario de `playwright.config.ts` y ambos entornos deben pasar.
- Las esperas de la E2E se basan en estados observables (`data-webgl`, `requestAnimationFrame` avanzado), no en tiempos fijos largos. Si hace falta un intervalo entre capturas, que sea corto y con nombre.

## Fuera de alcance

- Rigs, transformación, acabados, interfaz de la maqueta, sonido.
- Supabase (cliente, migraciones, autenticación): solo se instalan las dependencias.
- Vercel y despliegue.
- README completo.

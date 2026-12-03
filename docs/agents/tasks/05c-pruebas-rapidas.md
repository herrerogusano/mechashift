# Tarea 05c · Pruebas E2E más rápidas

Rama: `tarea/05c-pruebas-rapidas` (desde `main`, con la tarea 05b fusionada).

## Objetivo

Reducir el tiempo de la suite E2E (hoy unos 1,4 min por prueba de transformación con WebGL por software y fragmentos del CI de hasta 14 min 50 s frente a un límite de 15) **sin cambiar la aplicación ni lo que se comprueba**. Decisión del responsable del proyecto: las pruebas pueden renderizar a menor resolución salvo unas pocas pruebas finas a tamaño real; la aplicación y su resolución no cambian.

## Alcance

1. **Resolución de prueba.** Las pruebas funcionales y de transformación (matriz de vehículos × acabados, móvil, hangar, accesibilidad) se ejecutan con un lienzo de render menor (por ejemplo, ventana de 640×400 o equivalente en móvil, o limitando el `devicePixelRatio`/tamaño del búfer solo en pruebas). Debe hacerse **desde la configuración de Playwright o de las pruebas**, no con una rama de código de la aplicación activada por las pruebas; si hace falta un parámetro, que sea de diagnóstico y documentado.
2. **Pruebas finas a tamaño real.** Se mantienen a 1280×800 las que dependen de pocos píxeles: zona Luces en vehículo (las cuatro zonas de color al menos en un acabado por vehículo), contorno del cómic (`autoClear`) y encuadre épico por arriba. Lista explícita en un comentario de `playwright.config.ts`.
3. **Umbrales.** Revisar con medidas cada umbral de píxeles a la nueva resolución (`MIN_*`) y demostrar con las mutaciones existentes que siguen fallando cuando deben (al menos: poses de robot iguales, zona que no tiñe, cómic sin `autoClear`, animación congelada).
4. **Reparto del CI.** Equilibrar los fragmentos para que ninguno pase de 10 min en el CI (repartir por duración: separar archivos pesados, `fullyParallel`, o subir el número de fragmentos). Mantener el informe de Playwright siempre.
5. **Reintentos.** Se mantienen a 0 (decisión pendiente del responsable sobre 1 reintento con `failOnFlakyTests`; no se cambia en esta tarea).
6. **`cameraScale` obligatorio** en el tipo `Rig` (recomendación de 05b-r3): la cámara épica no cae en silencio a 1; cada rig declara su escala.

## Criterios de aceptación

- **CA1** — G1–G4 en verde.
- **CA2** — Tabla en el README (sección de pruebas) con el tiempo de la suite y del fragmento más largo antes y después, medido en el CI.
- **CA3** — El fragmento más largo del CI tarda 10 min o menos en dos ejecuciones seguidas del mismo commit.
- **CA4** — Las pruebas finas siguen a tamaño real y la lista coincide con el comentario de la configuración.
- **CA5** — Cada umbral revisado tiene su valor medido a la nueva resolución y su margen; las cuatro mutaciones del punto 3 fallan.
- **CA6** — Ningún cambio en `src/` salvo el de `cameraScale` obligatorio (y su prueba): `git diff main -- src` lo demuestra.
- **CA7** — CI en verde dos veces seguidas con el mismo commit.

## Directrices de Testing que aplican

G1–G6, G9, G10. G5: la suite completa en el CI. G7 y G8 sin cambios (sus pruebas deben seguir pasando).

## Fuera de alcance

Cambios visuales o de comportamiento de la aplicación; pulido de móvil (tarea 06).

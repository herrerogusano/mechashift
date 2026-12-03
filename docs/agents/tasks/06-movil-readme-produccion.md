# Tarea 06 · Móvil, README y pruebas contra producción

Rama: `tarea/06-movil-readme-produccion` (desde `main`, con la tarea 05c fusionada).

## Objetivo

Dejar la experiencia móvil completa y cómoda, documentar el proyecto y comprobar la aplicación desplegada en producción (`https://mechashift.vercel.app`, que se despliega sola al fusionar en `main`).

## Alcance

1. **Barra inferior en móvil (petición del responsable del proyecto: hoy es tan grande que tapa el vehículo).** En móvil quedan visibles solo los controles esenciales en una barra compacta: Transformar/Volver, el acabado activo y un acceso a colores. Acabados, colores y paletas pasan a una hoja inferior plegable que se abre al tocar y se cierra al tocar fuera, con Escape o al transformar. La hoja respeta el área segura del teléfono (`env(safe-area-inset-*)`), es accesible (diálogo o región con nombre, foco gestionado) y no tapa el vehículo mientras está cerrada.
2. **Encuadre en móvil por vehículo.** El vehículo en pose de vehículo (camión y caza incluidos, que hoy se cortan por los lados) y el robot (sin cortar por arriba ni tapado por la barra) caben en la zona visible por encima de la barra compacta, en Pixel 7 y en un teléfono pequeño (por ejemplo, 360×740). El encuadre tiene en cuenta el alto real de la barra.
3. **Orientación horizontal en móvil**: la interfaz no se rompe (sin desplazamiento horizontal, controles accesibles) y el vehículo se ve.
4. **Calidad adaptable**: revisar que en móvil la calidad baja (resplendor, partículas, contorno abaratado, densidad de píxeles limitada) se aplica y documentar los criterios. Sin cambios en escritorio.
5. **README completo** en español: qué es, capturas (de la propia aplicación, guardadas en `docs/img/`), cómo funciona (rigs como datos, ritmo épico, acabados, Supabase con RLS), cómo ejecutarlo en local (variables por su nombre, sin valores), scripts, pruebas (unitarias, E2E, RLS, resoluciones y fragmentos), despliegue (Vercel enlazado a `main`), flujo de agentes (`CLAUDE.md`, `.claude/agents/`, `docs/agents/`) y limitaciones conocidas. Sin rutas locales, datos personales, costes ni marcas.
6. **E2E contra producción**: un subconjunto marcado (por ejemplo, etiqueta `@produccion`) que se puede ejecutar con `BASE_URL=https://mechashift.vercel.app`: carga sin errores de consola, los cuatro vehículos se transforman y vuelven con al menos un acabado, cambio de color, hangar con sesión (guardar, recargar, cargar, borrar) en escritorio y móvil, y axe. Script `npm run e2e:prod`. Debe dejar el hangar del usuario de prueba vacío.

7. **Avisos en dispositivos lentos** (observación de 05c-r1): el aviso «cargado en el taller» cuenta sus 5 s aunque el hilo principal esté ocupado, así que en un dispositivo lento puede desaparecer sin verse. El aviso debe permanecer visible al menos su tiempo desde que se pinta (por ejemplo, contar desde el primer fotograma en que se muestra) y anunciarse por `aria-live`.

## Criterios de aceptación

- **CA1** — G1–G4 en verde.
- **CA2** — E2E en Pixel 7 y en 360×740: con la hoja cerrada, el rectángulo del vehículo en pose de vehículo y del robot (cámara final) queda dentro de la zona visible por encima de la barra para los cuatro vehículos (margen con nombre, medido con las muestras frescas del panel de diagnóstico).
- **CA3** — E2E móvil: abrir la hoja, cambiar acabado, color y paleta, cerrarla (toque fuera, Escape, Transformar); el foco vuelve a su origen; axe sin violaciones `serious` ni `critical` con la hoja abierta y cerrada.
- **CA4** — E2E en horizontal (por ejemplo, Pixel 7 apaisado): sin desplazamiento horizontal, Transformar accesible, transformación completa.
- **CA5** — Escritorio sin cambios visuales en la interfaz (las pruebas de escritorio existentes siguen pasando sin tocar sus umbrales).
- **CA6** — README completo según el punto 5, revisado con G6 y G9 y sin rutas locales ni datos personales (búsqueda documentada).
- **CA7** — `npm run e2e:prod` pasa contra producción tras desplegar esta rama (lo ejecutan el orquestador y Testing después de la fusión; en la rama se valida contra la vista previa si es accesible o contra un build local con `BASE_URL`).
- **CA8** — Comparación visual de móvil antes y después (capturas fuera del repo) y nota de Testing.
- **CA9** — CI de la rama en verde.

## Directrices de Testing que aplican

G1–G10. G5 también contra producción (CA7).

## Fuera de alcance

Retoques de neón, selector de acabados y sonido (tarea de mejoras posterior); borrador de entrega (tarea 07).

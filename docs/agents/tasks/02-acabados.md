# Tarea 02 · Sistema de acabados

Rama: `tarea/02-acabados` (desde `main`, con la tarea 01 fusionada).

## Objetivo

Implementar los siete acabados sobre el modelo `Finish` de la tarea 01, cada uno con sus materiales, iluminación, entorno, efectos, kit de piezas decorativas y curva de frenado, y un selector mínimo para cambiar de acabado en vivo. El coche debe transformarse completo con cualquiera de ellos.

## Especificación de referencia

| Acabado | Id | Referencia |
|---|---|---|
| Low-poly plano | `low-poly-plano` | `docs/design/estilos/01-low-poly-plano.html` (ya implementado) |
| Metálico pulido | `metalico-pulido` | `docs/design/estilos/02-metalico-pulido.html` |
| Cel-shading de cómic | `comic` | `docs/design/estilos/03-cel-shading-comic.html` |
| Neón sci-fi | `neon` | `docs/design/estilos/04-neon-sci-fi.html` |
| Juguete de plástico | `juguete` | `docs/design/estilos/05-juguete-plastico.html` |
| Mecha industrial | `industrial` | `docs/design/estilos/06-mecha-industrial.html` |
| Infernal | `infernal` | `docs/design/estilos/07-infernal.html` |

Se reproduce lo que muestra cada HTML (objeto `STYLE`: materiales, luces, fondo, niebla, efectos, `kit`, curva de frenado, `onLock`, `pipeline`). No se reinterpreta.

## Alcance

1. Los seis acabados restantes en `src/lib/finishes/`, registrados en el índice, sin cambios en `src/lib/rigs/car.ts` salvo los que exija el modelo (y justificados).
2. Kit decorativo por acabado para el coche (`kits.car`), con las piezas y proporciones del HTML correspondiente.
3. Curva de frenado propia de cada acabado (low-poly suave, metálico preciso, cómic y juguete con rebote, neón brusco, industrial con golpe final, infernal suave), como en la referencia.
4. Efectos de postproceso y partículas de cada acabado (resplandor, contorno, viñeta, estela, chispas, fuego…) como en la referencia. **Cómic:** el contorno con `OutlineEffect` requiere `autoClear = true` (lección de la fase de diseño: sin ello el lienzo no se borra entre fotogramas y el robot no llega a verse montado).
5. Aleatoriedad visual (partículas, decoración) con generador con semilla; nada de `Math.random()` en poses ni en lo que comprueban las pruebas.
6. Cambio de acabado en vivo, sin recargar, en estado `vehicle` y en estado `robot`. Durante `transforming`/`reverting` el cambio se aplica al terminar o se bloquea el control (documentar la elección). Se liberan geometrías, materiales, texturas y pasadas del acabado anterior (sin fugas de memoria de GPU).
7. Selector provisional accesible (por ejemplo, un `<select>` o grupo de botones «Acabado») y el atajo de teclado **A** para pasar al siguiente acabado. La interfaz definitiva es de la tarea 3.
8. Estado observable: el contenedor de la escena expone `data-finish` con el id del acabado activo.
9. Calidad adaptable: en móvil o con calidad reducida se reducen los efectos caros (resplandor, contorno, partículas), como establece la decisión de diseño de los acabados.
10. `?finish=<id>` en la URL fija el acabado inicial (útil para pruebas y para la comparación visual). Un id desconocido cae en el acabado por defecto sin error.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde.
- **CA2** — Pruebas unitarias para cada acabado: define material para cada ranura que usa el coche y su kit; curva de frenado con `ease(0) = 0`, `ease(1) = 1` y sin `NaN` en un barrido (las curvas con rebote pueden salirse de `[0, 1]` en medio; se documenta); acepta los cuatro colores de zona; ids únicos y los siete registrados.
- **CA3** — Prueba unitaria de que cambiar de acabado no requiere tocar el rig: `poseAt` para todas las piezas del coche con la curva de cada acabado cumple G4 (0 → vehículo, 1 → robot, sin `NaN`).
- **CA4** — E2E (escritorio): para cada uno de los siete acabados, con `?finish=<id>`, la transformación completa llega a `robot` y vuelve a `vehicle`, sin errores de consola.
- **CA5** — E2E (escritorio): para cada acabado, las capturas en `vehicle` y en `robot` difieren por encima del umbral, el lienzo no es uniforme y dos capturas durante `transforming` difieren. Esta prueba debe detectar el fallo del contorno sin `autoClear`: se comprueba en una copia temporal quitando `autoClear = true` del cómic.
- **CA6** — E2E: dos acabados distintos producen capturas distintas del coche en reposo por encima de un umbral con nombre (cambiar de acabado se ve).
- **CA7** — E2E: el selector y la tecla **A** cambian `data-finish` en vivo en estado `vehicle` y en estado `robot`, sin errores de consola, y la transformación sigue funcionando después.
- **CA8** — E2E en móvil emulado: al menos low-poly, cómic e infernal se transforman completos y vuelven, sin errores de consola.
- **CA9** — Prueba (unitaria o E2E) de que al cambiar de acabado se liberan los recursos del anterior (por ejemplo, `renderer.info.memory` no crece tras varios ciclos de cambio, o los `dispose` se llaman).
- **CA10** — axe sin violaciones `serious` ni `critical`; el selector tiene nombre accesible.
- **CA11** — Comparación visual: por cada acabado, una captura de la app y una de la referencia con el mismo progreso, guardadas fuera del repo, y una nota de Testing sobre si coinciden.
- **CA12** — G9 sin resultados; los nombres de los acabados en la interfaz son los de esta tarea.
- **CA13** — CI de la rama en verde, con la duración de la suite E2E por debajo del límite del trabajo.

## Directrices de Testing que aplican

G1–G6, G8 (selector y axe), G9, G10. G7 `N/A`. G5 «cambiar un color cambia la captura»: `N/A` (tarea 3).

## Notas técnicas

- La suite E2E crece mucho (7 acabados). Mantener `workers: 1` y vigilar el tiempo total; si hace falta, en el CI se puede repartir por proyectos o fragmentos (`--shard`) sin perder cobertura.
- Reutilizar la espera de GPU lista y de fotogramas estables de la tarea 01: los acabados con postproceso compilan más shaders y el parón inicial será mayor. Al cambiar de acabado en vivo puede haber otro parón: la prueba espera de nuevo a fotogramas estables antes de transformar.

- Observaciones de Testing en la tarea 01 que se resuelven aquí: (a) el trabajo E2E del CI sube siempre el informe de Playwright como artefacto (no solo si falla), para conservar duraciones y huecos medidos; (b) la espera de fotogramas estables de `openScene` tiene un tiempo máximo propio con nombre, para que un entorno lento falle con un mensaje claro y no por el límite global de la prueba.

## Fuera de alcance

Interfaz definitiva, colores y paletas, sonido (tarea 3); Supabase (tarea 4); otros vehículos (tarea 5).

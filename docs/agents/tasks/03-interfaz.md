# Tarea 03 · Interfaz de la pantalla principal

Rama: `tarea/03-interfaz` (desde `main`, con la tarea 02 fusionada).

## Objetivo

Sustituir los controles provisionales por la interfaz de la maqueta elegida: estudio 3D a pantalla completa con paneles de cristal neutro, selector de vehículo, acabados, colores por zona, paletas rápidas, telemetría, atajos de teclado y sonido sintetizado. El hangar y el inicio de sesión son de la tarea 04.

## Especificación de referencia

- Pantalla principal, escritorio y móvil: `docs/design/web/05-hibrido-estudio-hud.html` (vistas «Principal» en «Escritorio» y «Móvil»). Se reproduce: cabecera con la marca, panel de telemetría (Estado, Transformaciones, Acabado), control de sonido con atajo **M**, selector de vehículo con atajos **1–4**, selector de acabado con atajo **A**, cuatro zonas de color con su valor hexadecimal, botón Transformar/Volver (sin rótulo «Espacio»), indicación «Arrastra para girar · rueda para acercar» y el color de acento de la interfaz según el acabado activo.
- Paletas rápidas: la maqueta 05 no las dibuja; se toman las ocho de `docs/design/web/02-configurador-panel-lateral.html` (Atardecer, Medianoche, Bosque, Polar, Lava, Pista, Arena y Ciber, con sus cuatro colores) y se presentan con el lenguaje visual de la 05.
- Colores de acento por acabado: los de los botones de acabado de la maqueta 02 (`--a`), salvo que el HTML del acabado indique otro.

## Alcance

1. **Disposición** de la maqueta 05 en escritorio y móvil (diseño adaptable; en móvil, paneles plegables o en hoja inferior como en la maqueta). Fuentes de la maqueta (Inter y Space Grotesk) servidas con `next/font` de forma que el build no dependa de red en tiempo de ejecución.
2. **Selector de vehículo** Coche / Moto / Camión / Caza con atajos 1–4. Mientras no existan los rigs de la tarea 05, Moto, Camión y Caza aparecen desactivados (`aria-disabled`) con una indicación accesible de que llegarán pronto; el coche es el único activo. El código debe quedar listo para activarlos registrando sus rigs.
3. **Selector de acabado** como grupo accesible de siete opciones (sustituye al `<select>` provisional) con atajo **A**; se mantiene el bloqueo durante la transformación de la tarea 02.
4. **Colores**: cuatro zonas (Carrocería, Detalles, Acento, Luces) con selector libre (`<input type="color">` o equivalente accesible) y campo hexadecimal editable; validación de hexadecimal de 6 dígitos (mayúsculas y minúsculas, con o sin `#`); cambios en vivo sobre el vehículo, también durante la transformación.
5. **Zona «Luces»** tiñe los ojos del robot y los faros del vehículo (decisión del responsable del proyecto).
6. **Cada zona produce un cambio visible en todos los acabados.** Donde la referencia de un acabado usa un color fijo para lo que corresponde a una zona (aristas del neón, rayas de peligro del industrial, brillo del infernal), la zona sustituye ese color respetando el carácter del acabado (por ejemplo, en el industrial el acento tiñe las rayas; en el neón el acento y las luces tiñen las aristas; en el infernal el acento tiñe el brillo). Se documenta la correspondencia por acabado en el README. *Decisión provisional del orquestador, pendiente de revisión del responsable del proyecto.*
7. **Paletas rápidas**: ocho botones con nombre accesible («Paleta Atardecer»…) que aplican los cuatro colores.
8. **Telemetría**: Estado (Vehículo / Transformando / Robot / Volviendo), número de transformaciones de la sesión y acabado activo, con `aria-live` cortés para el estado.
9. **Sonido** sintetizado con Web Audio, **desactivado por defecto**, con botón «Sonido» (estado en `aria-pressed`) y atajo **M**: sonidos para la transformación (servos y encaje, sincronizados con el ritmo épico), la vuelta y el cambio de acabado. El `AudioContext` se crea solo tras una interacción del usuario. Sin archivos de audio.
10. **Atajos**: 1–4, A, M, barra espaciadora (transformar/volver). No se disparan mientras el foco está en un campo de texto o en un selector de color. **G** (hangar) queda reservado para la tarea 04.
11. **Acento de la interfaz** según el acabado activo, con contraste suficiente (AA) del texto sobre el acento en los siete acabados.
12. **Estado observable** para pruebas: `data-vehicle`, `data-finish`, `data-transform-state` y `data-colors` (los cuatro hexadecimales) en el contenedor de la escena.
13. Lógica pura en `src/lib/` (validación de colores, paletas, mapa de atajos, contraste) con pruebas unitarias.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde.
- **CA2** — Pruebas unitarias: validación de colores (6 dígitos, mayúsculas, minúsculas, con y sin `#`, e inválidos: 3 dígitos, 8 dígitos, caracteres no hexadecimales, vacío); las ocho paletas con cuatro colores válidos y nombres únicos; el contraste del texto sobre el acento de cada acabado cumple AA (4,5:1).
- **CA3** — E2E escritorio: los atajos 1 (coche), A, M y barra espaciadora hacen lo que indican; 2–4 no cambian de vehículo mientras estén desactivados; ningún atajo actúa con el foco en un campo de color o hexadecimal.
- **CA4** — E2E: cambiar el color de cada una de las cuatro zonas cambia `data-colors` y cambia la captura del lienzo por encima de un umbral con nombre, **en cada uno de los siete acabados** (al menos en estado `vehicle`; la zona Luces se comprueba también en `robot`). Un hexadecimal inválido no se aplica y muestra un error accesible.
- **CA5** — E2E: aplicar una paleta cambia las cuatro zonas a sus valores y cambia la captura.
- **CA6** — E2E: la telemetría muestra el estado correcto en cada fase y el contador sube en 1 por transformación completa.
- **CA7** — E2E: el sonido está desactivado al cargar (`aria-pressed="false"` y ningún `AudioContext` creado antes de activarlo); al activarlo y transformar, se crea un `AudioContext` en estado `running` y se programan nodos de sonido (comprobable instrumentando `AudioContext` en la página), sin errores de consola.
- **CA8** — E2E: el color de acento de la interfaz cambia al cambiar de acabado (variable CSS observable).
- **CA9** — E2E en móvil emulado: la interfaz es usable sin desplazamiento horizontal; los controles principales (transformar, acabado, colores, sonido) son accesibles y operables por toque; la transformación completa funciona.
- **CA10** — axe sin violaciones `serious` ni `critical` en escritorio y móvil, en estados `vehicle` y `robot` y con al menos tres acabados; todos los botones con nombre accesible; navegación completa por teclado con foco visible.
- **CA11** — Comparación visual con la maqueta 05 (escritorio y móvil): capturas de la app junto a las de la maqueta guardadas fuera del repo y nota de Testing.
- **CA12** — G9 sin resultados; revisión a ojo de textos y nombres de paletas.
- **CA13** — CI de la rama en verde.

## Directrices de Testing que aplican

G1–G6, G8, G9, G10. G5 completo para el coche y los siete acabados, incluido «cambiar un color cambia la captura». G7 `N/A`.

## Notas técnicas

- Las pruebas E2E por acabado y por zona multiplican la suite: agrupar por acabado en una misma página (cambiando de acabado en vivo y esperando fotogramas estables) en lugar de recargar por cada combinación, y vigilar el tiempo de los fragmentos del CI.
- Los colores no deben recrear materiales en cada cambio: actualizar el color de los materiales existentes.

## Fuera de alcance

Hangar, inicio de sesión, botón Guardar y atajo G (tarea 04); rigs de moto, camión y caza (tarea 05); pulido de rendimiento en móvil (tarea 06).

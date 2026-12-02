# Tarea 05a · Rig de la moto (muestra visual)

Rama: `tarea/05a-moto` (desde `main`, con la tarea 04 fusionada).

## Objetivo

Añadir la moto como segundo vehículo completo: rig como datos, transformación en robot con el ritmo épico, los siete acabados con su kit decorativo para la moto, colores, hangar y selector. La moto es la **muestra visual** que el responsable del proyecto aprueba antes de hacer el camión y el caza (tarea 05b): su calidad marca el listón de los otros dos.

## Especificación de referencia

No hay HTML de la moto. Se diseña con **el mismo modelo de datos y el mismo lenguaje visual** que el coche (`src/lib/rigs/car.ts` y `docs/design/estilos/*.html`):

- Low-poly de primitivas (cajas, cilindros, prismas), proporciones robustas, piezas que se ven pasar de un sitio a otro durante la transformación (nada aparece ni desaparece por escala cero salvo detalles mínimos).
- Pose de vehículo: moto deportiva/naked reconocible (dos ruedas, depósito, asiento, horquilla, manillar, faro, escape, carenado). Pose de robot: humanoide más esbelto y ágil que el del coche, con las ruedas como elementos visibles (por ejemplo, en hombros o espalda y en las piernas), el faro integrado en el pecho y una cabeza propia que sube y enciende los ojos en el tramo de cámara lenta, como el coche.
- Secuencia de piezas con ventanas escalonadas que lean bien con el ritmo épico (cuerpo montado antes de 0,66 de progreso, cabeza y ojos en el tramo lento 0,66–0,92, encaje al final).
- Encuadre de cámara (vehículo, robot y trayectoria épica) ajustado a la silueta de la moto y del robot, sin cortar la cabeza en escritorio ni en móvil.
- Kits decorativos por acabado para la moto (`kits.bike` en cada acabado), coherentes con el kit del coche de ese acabado (por ejemplo, alerón/aletas en metálico, pivotes en juguete si el responsable los mantiene, rayas en industrial, cuernos/púas en infernal, ninguno en cómic y neón si sus referencias no tienen kit).
- Sin marcas ni diseños reconocibles de motos o robots existentes (G9).

## Alcance

1. `src/lib/rigs/bike.ts` con el mismo tipo que el coche; registro de la moto en `src/lib/vehicles.ts` y activación del botón Moto (atajo 2) en el selector.
2. Kits de la moto en los siete acabados, sin cambiar el modelo `Finish` salvo lo imprescindible (justificado).
3. Zonas de color: las cuatro zonas producen cambio visible en la moto en los siete acabados (mismo criterio que el coche; Luces tiñe faro y ojos).
4. Hangar: guardar, listar y cargar una moto; miniatura de la moto en las tarjetas.
5. Cambio de vehículo en vivo (solo en estado `vehicle` o `robot`, bloqueado durante la transformación, como el acabado), liberando los recursos del rig anterior.
6. `data-vehicle` refleja el vehículo activo; `?vehicle=bike` fija el inicial (útil para pruebas y capturas).
7. Capturas para la muestra: moto en vehículo, a mitad de transformación (~0,5 y ~0,8 de progreso) y en robot, con al menos low-poly, metálico, cómic e infernal, en escritorio, guardadas en `C:\Users\herre\AppData\Local\Temp\claude\b9bc9a1081824f00\992c0120-ee6c-4550-a261-7a2d0c5be7c4\scratchpad\shots\05a\`.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde.
- **CA2** — G4 para el rig de la moto: cada pieza con pose de vehículo y de robot; `poseAt` en 0 y 1 coincide con ellas; barrido sin `NaN`; ventanas en `[0, 1]` con `t0 < t1`; ids únicos; con la curva y el kit de cada acabado.
- **CA3** — Prueba unitaria de que la cabeza y los ojos de la moto se mueven dentro del tramo lento del ritmo (sus ventanas terminan después de 0,66) y de que el cuerpo está montado antes de 0,66.
- **CA4** — E2E escritorio: con la moto y cada uno de los siete acabados, la transformación llega a `robot` y vuelve a `vehicle` sin errores de consola, con capturas vehículo/robot distintas (misma cámara, con el deslizador de diagnóstico) y animación real durante `transforming`.
- **CA5** — E2E: las cuatro zonas de color cambian la captura de la moto en los siete acabados (en `vehicle`; Luces también en `robot`).
- **CA6** — E2E: el atajo 2 y el botón Moto cambian `data-vehicle` a `bike` en vivo; el cambio está bloqueado durante la transformación; tras varios cambios coche ↔ moto, `renderer.info.memory` no crece entre vueltas.
- **CA7** — E2E móvil: la moto se transforma y vuelve con low-poly, cómic e infernal; el robot no queda cortado por arriba.
- **CA8** — E2E del hangar con sesión real (se omite sin variables): guardar una moto, recargar, cargarla y comprobar `data-vehicle="bike"`, acabado y colores; borrarla. Los hangares quedan vacíos.
- **CA9** — axe sin violaciones `serious` ni `critical` con la moto en `vehicle` y `robot`.
- **CA10** — G9 sin resultados y revisión a ojo de que la moto y su robot no imitan diseños reconocibles.
- **CA11** — Capturas del punto 7 del alcance y nota visual de Testing (legibilidad de la silueta, piezas que se ven transformar, coherencia con el coche).
- **CA12** — CI de la rama en verde, sin que ningún fragmento supere 15 min (repartir si hace falta).

## Directrices de Testing que aplican

G1–G10 (G7 solo en lo que toca a guardar `vehicle = 'bike'`, que la migración ya permite).

## Notas técnicas

- Reutilizar las utilidades E2E existentes (`openScene`, capturas preparadas en la página, `annotateCycle`); nada de lecturas síncronas del lienzo durante una animación.
- La suite crece con los siete acabados de la moto: vigilar los fragmentos del CI y agrupar acabados en una misma página cuando se pueda.

## Fuera de alcance

Camión y caza (tarea 05b); pulido de móvil y despliegue (tarea 06).

# Tarea 05b · Rigs del camión y del caza

Rama: `tarea/05b-camion-caza` (desde `main`, con la tarea 05a fusionada).

## Objetivo

Completar los cuatro vehículos: camión y caza a reacción con su transformación en robot, los siete acabados con su kit, colores, hangar y selector, con el mismo nivel de calidad que la moto (tarea 05a), que es el listón.

## Especificación de referencia

Mismo modelo de datos, mismo lenguaje visual y mismos criterios de diseño que el coche y la moto (`src/lib/rigs/car.ts`, `src/lib/rigs/bike.ts`, `docs/design/estilos/*.html`, informe `docs/agents/reviews/05a-r*.md`):

- **Camión:** cabina de camión rígido o tractora con caja o remolque corto, ruedas dobles atrás, parrilla, faros, depósitos laterales y escapes verticales. Robot: el más pesado y ancho de los cuatro (piernas gruesas, hombros con las ruedas o los depósitos, cabina como pecho o mochila), más lento de aspecto pero con el mismo ritmo épico. Debe caber en el encuadre (es el más alto).
- **Caza a reacción:** fuselaje con cabina, alas en flecha o delta, derivas, toberas y tren de aterrizaje recogido o mínimo; en pose de vehículo, apoyado sobre la peana (tren desplegado o soportes). Robot: esbelto y anguloso; las alas pasan a la espalda o a los brazos, las toberas a piernas o pies, la cabina a pecho, y la cabeza sale del morro o del lomo en el tramo lento. Sin imitar aviones ni robots reconocibles.
- Ventanas escalonadas que lean bien con el ritmo épico (cuerpo montado antes de 0,66, cabeza y ojos en el tramo lento 0,66–0,92, encaje al final). Piezas que viajan, sin desapariciones por escala cero salvo detalles mínimos.
- Kits por acabado para ambos (`kits.truck`, `kits.jet`), coherentes con los del coche y la moto.
- Zonas de color con cambio visible en los siete acabados; Luces tiñe faros (o luces de navegación del caza) y ojos.

## Alcance

1. `src/lib/rigs/truck.ts` y `src/lib/rigs/jet.ts`, registrados en `src/lib/vehicles.ts`; botones Camión (3) y Caza (4) activos.
2. Kits de ambos en los siete acabados.
3. Hangar: guardar, cargar y miniatura de ambos.
4. Encuadre de cámara (vehículo, robot y trayectoria épica) para cada uno, sin cortar el robot en escritorio ni en móvil.
5. Capturas: cada vehículo en 0, 0,5, 0,8 y robot con los siete acabados, en escritorio, en `C:\Users\herre\AppData\Local\Temp\claude\b9bc9a1081824f00\992c0120-ee6c-4550-a261-7a2d0c5be7c4\scratchpad\shots\05b\`.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde.
- **CA2** — G4 para los rigs del camión y del caza (poses, `poseAt` en 0 y 1, barrido sin `NaN`, ventanas válidas, ids únicos, con la curva y el kit de cada acabado).
- **CA2b** — Prueba de contacto (funciones de `src/lib/rigs/contact.ts`) para las articulaciones de las piernas de ambos robots, endurecida según la recomendación de 05a-r2: el solape máximo se limita en relación con el alto de la pieza de abajo (por ejemplo, la mitad) en lugar de un valor fijo, y ninguna pieza queda por debajo de y = 0 en pose de robot. Se aplica también a la moto y al coche si no rompe nada (si el coche tiene un hueco real, se documenta y se corrige).
- **CA3** — Tramos del ritmo: cuerpo montado antes de 0,66 y cabeza/ojos en el tramo lento, para ambos.
- **CA4** — E2E escritorio: camión y caza con cada uno de los siete acabados llegan a `robot` y vuelven, sin errores de consola, con vehículo/robot distintos con la misma cámara y animación real durante `transforming`.
- **CA5** — E2E: las cuatro zonas de color cambian la captura de ambos en los siete acabados (Luces también en `robot`).
- **CA6** — E2E: los atajos 3 y 4 y sus botones cambian `data-vehicle` en vivo; bloqueados durante la transformación; tras ciclos coche → moto → camión → caza → coche, la memoria de GPU vuelve a los mismos valores por vehículo.
- **CA7** — E2E móvil: camión y caza se transforman y vuelven con low-poly, cómic e infernal; el robot no queda cortado.
- **CA8** — E2E del hangar con sesión real (se omite sin variables): guardar camión y caza, recargar, cargarlos y comprobar `data-vehicle`, acabado y colores; borrarlos. Hangares vacíos al terminar.
- **CA9** — axe sin violaciones `serious` ni `critical` con camión y caza en `vehicle` y `robot`; el selector ya no muestra «Pronto».
- **CA10** — G9 sin resultados y revisión a ojo de que ni el camión, ni el caza, ni sus robots imitan diseños reconocibles.
- **CA11** — Capturas del punto 5 y nota visual de Testing comparándolos con la moto y el coche.
- **CA12** — CI de la rama en verde, sin que ningún fragmento supere 15 min (repartir si hace falta).

## Directrices de Testing que aplican

G1–G10.

## Notas técnicas

- Reutilizar la generalización hecha en la tarea 05a (constructores de piezas compartidos, anclas del infernal, cambio de vehículo con liberación de recursos, cámara épica fijada al final).
- La suite crece: agrupar acabados por página, vigilar los fragmentos del CI y evitar lecturas síncronas del lienzo durante animaciones.

## Fuera de alcance

Pulido de móvil, README final, despliegue y E2E contra producción (tarea 06).

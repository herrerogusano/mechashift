# Tarea 01 · Escena 3D, rig del coche y transformación épica

Rama: `tarea/01-coche-transformacion` (desde `main`).

## Objetivo

Sustituir la sonda por la escena real de MechaShift con el coche: rig como datos, poses calculadas por una función pura, transformación vehículo → robot con el ritmo «épico con cámara» y vuelta robot → vehículo, todo con un acabado de referencia (low-poly plano). Esta tarea fija el modelo de datos de rigs, del ritmo y de los acabados sobre el que se construyen las tareas 2 y 5.

## Especificación de referencia

- Rig del coche (piezas, poses de vehículo y robot, ventanas temporales, puntos de control) y núcleo común de secuencia: `docs/design/estilos/01-low-poly-plano.html`. El rig es el mismo en los siete estilos.
- Ritmo: `docs/design/ritmos/03-epico-camara.html`, objeto `RHYTHM` y su uso (duración 3,6 s, vuelta 1,8 s, `remap` con cámara lenta entre 0,66 y 0,92 de progreso, trayectoria de cámara `camera(p)`, `camEndAz`, `camMinTravel`, destello y sacudida al encajar).
- Acabado de referencia: low-poly plano (`01-low-poly-plano.html`): materiales, iluminación, entorno, kit de piezas decorativas y curva de frenado.

Se reproduce lo que muestran los HTML; no se reinterpreta. Si algo no se puede trasladar tal cual a React Three Fiber, se explica en la entrega.

## Alcance

1. **Modelo de datos del rig** en `src/lib/rigs/types.ts` y **rig del coche** en `src/lib/rigs/car.ts`, siguiendo `develop.md` (geometría por primitivas, ranura de color, pose de vehículo, pose de robot, ventana `[t0, t1]`, punto de control opcional). Lista de piezas y valores trasladados del HTML de referencia.
2. **Pose pura** `poseAt(part, progress, easing?)` en `src/lib/rigs/pose.ts`: sin efectos secundarios ni aleatoriedad; `poseAt(part, 0)` = pose de vehículo y `poseAt(part, 1)` = pose de robot. La curva de frenado llega como parámetro (la aporta el acabado).
3. **Ritmo épico** en `src/lib/rhythm/epic.ts`: duraciones, `remap`, trayectoria de cámara y parámetros de destello y sacudida, como datos y funciones puras.
4. **Acabado como datos** en `src/lib/finishes/`: tipo `Finish` (fábrica de materiales por ranura, iluminación, entorno, efectos, kit decorativo y curva de frenado) y la implementación `low-poly-plano`. El diseño del tipo debe permitir añadir los otros seis acabados en la tarea 2 sin tocar el rig.
5. **Escena** (`src/components/scene/`): lienzo a pantalla completa, coche renderizado con el acabado de referencia, sombras e iluminación del HTML, cámara con órbita del usuario en estado de reposo y la trayectoria épica durante la transformación.
6. **Línea de tiempo GSAP** que anima un único `progress` de 0 a 1 aplicando `remap`; cada pieza lee `poseAt`. Vuelta al vehículo con su duración y el encuadre normal.
7. **Estado observable**: el contenedor de la escena expone `data-transform-state` con `vehicle | transforming | robot | reverting`.
8. **Control provisional**: un botón accesible «Transformar» / «Volver» y la barra espaciadora como atajo. La interfaz definitiva es de la tarea 3; aquí basta un botón mínimo sin rótulo de tecla.
9. **Movimiento reducido**: con `prefers-reduced-motion: reduce`, fundido corto entre vehículo y robot, sin trayectoria de cámara, destello ni sacudida, y llegando al estado `robot`.
10. **Diagnóstico** `?debug=1`: deslizador de `progress` (0–1) con nombre accesible y ejes de las piezas. Con el deslizador se puede fijar cualquier pose sin reproducir la animación.
11. **Calidad adaptable mínima**: límite de `devicePixelRatio` para no disparar el coste en móvil. El ajuste fino es de la tarea 6.
12. **Lectura de píxeles en pruebas**: decidir y documentar si `preserveDrawingBuffer` se mantiene solo en pruebas/diagnóstico o siempre (riesgo señalado en la tarea 00). La sonda de la tarea 00 se retira o se integra; las utilidades de `tests/e2e/utils/` se reutilizan.
13. Colores: el coche usa los colores por defecto del acabado de referencia. Los selectores de color son de la tarea 3, pero los materiales deben poder recibir los cuatro colores de zona (carrocería, detalles, acento, luces u ojos) como entrada.

## Archivos previstos

`src/lib/rigs/{types,car,pose}.ts` y sus pruebas, `src/lib/rhythm/epic.ts` y su prueba, `src/lib/finishes/{types,index,low-poly-plano}.ts` y sus pruebas, `src/components/scene/*`, `src/app/page.tsx`, `tests/e2e/transform.spec.ts`, `tests/e2e/a11y.spec.ts` (actualizada), `tests/e2e/utils/*` (reutilizadas o ampliadas). Retirada de `src/components/probe/*` y `src/lib/probe/*` si dejan de usarse, junto con sus pruebas.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde (`typecheck`, `lint` con 0 avisos, `build`).
- **CA2** — Pruebas unitarias del rig del coche según G4: cada pieza tiene pose de vehículo y de robot; `poseAt(part, 0)` y `poseAt(part, 1)` coinciden con ellas (tolerancia numérica con nombre); barrido de `progress` de 0 a 1 en pasos de 0,01 sin `NaN` ni infinitos; todas las ventanas dentro de `[0, 1]` con `t0 < t1`; ids de pieza únicos.
- **CA3** — Pruebas unitarias del ritmo: `remap` monótono, `remap(0) = 0`, `remap(1) = 1`, y el tramo de cámara lenta entre 0,66 y 0,92 avanza más despacio que el tramo anterior (pendiente menor). `camera(p)` sin `NaN` en el barrido. Duraciones 3,6 s y 1,8 s.
- **CA4** — Pruebas unitarias del acabado de referencia: define material para cada ranura que usa el rig del coche, una curva de frenado con `ease(0) = 0` y `ease(1) = 1`, y acepta los cuatro colores de zona.
- **CA5** — E2E en escritorio y móvil emulado: al cargar `/`, `data-transform-state="vehicle"`; al pulsar «Transformar», pasa por `transforming` y llega a `robot`; al pulsar «Volver», pasa por `reverting` y llega a `vehicle`. Lo mismo con la barra espaciadora.
- **CA6** — E2E: las capturas del lienzo en estado `vehicle` y en estado `robot` difieren por encima de un umbral con nombre; y durante `transforming` dos capturas separadas en el tiempo difieren (se ve la animación real, no solo las poses finales). Lienzo no uniforme en ambos estados.
- **CA7** — E2E: la duración medida de vehículo a robot está entre 3,6 s y un margen superior con nombre que tolere SwiftShader (por ejemplo, 3,6–6 s), y la vuelta es más corta que la ida.
- **CA8** — E2E con `prefers-reduced-motion: reduce` emulado: la transformación llega a `robot` en menos de 1,5 s y vuelve a `vehicle`.
- **CA9** — E2E con `?debug=1`: existe un deslizador de progreso con nombre accesible; al fijarlo en 0 y en 1, las capturas difieren por encima del umbral de CA6. Sin `?debug=1`, el deslizador no existe.
- **CA10** — Sin errores en la consola del navegador ni excepciones de página en ninguna de las pruebas E2E anteriores.
- **CA11** — axe sin violaciones `serious` ni `critical` en `/` (escritorio y móvil). El botón tiene nombre accesible en ambos estados.
- **CA12** — G9 sin resultados; revisión a ojo de nombres de piezas y textos nuevos.
- **CA13** — CI de la rama en verde (calidad, E2E y gitleaks).

## Directrices de Testing que aplican

- G1, G2, G3, G6, G9, G10: sí.
- G4: rig del coche, ritmo y acabado de referencia. Validación de colores hexadecimales: solo si esta tarea introduce la función (si no, `N/A`; es de la tarea 3). Esquema del hangar: `N/A`.
- G5: coche y acabado de referencia, escritorio y móvil, diferencia de píxeles, consola sin errores. «Cada vehículo» y «cada acabado»: solo el coche y low-poly plano en esta tarea. «Cambiar un color cambia la captura»: `N/A` (tarea 3).
- G7: `N/A`.
- G8: axe en `/`, nombre accesible del botón y movimiento reducido. Hangar e inicio de sesión: `N/A`.
- Comprobación de que las directrices pueden fallar: para G4 (una pose con `NaN` o una ventana con `t0 >= t1` en una copia) y para CA6 (poses de robot iguales a las de vehículo en una copia, la diferencia de capturas debe fallar).

## Notas técnicas para Develop

- **Lección de la fase de diseño:** `OutlineEffect` de three r186 deja el lienzo sin borrar si no se fija `autoClear = true`. No se usa en este acabado, pero el diseño del tipo `Finish` debe permitir efectos de postproceso, y la E2E de animación real (CA6) es la que detectaría ese fallo.
- Valores en el HTML calculados con `Math.random()` (partículas, decoración) no entran en `poseAt`. Si el acabado de referencia los usa para algo visual, se sustituyen por un generador con semilla.
- La cámara épica parte de la posición en la que el usuario dejó la órbita y termina en contrapicado frontal, como en la referencia (`camEndAz`, `camMinTravel`, `blend`).
- Las esperas de las E2E se basan en `data-transform-state`, no en tiempos fijos.

## Fuera de alcance

- Los otros seis acabados y el selector de acabado (tarea 2).
- Interfaz de la maqueta, selector de colores, paletas, telemetría y sonido (tarea 3).
- Supabase y hangar (tarea 4).
- Moto, camión y caza (tarea 5).

# Tarea 06b · Mejoras tras la prueba de uso

Rama: `tarea/06b-mejoras` (desde `main`, con la tarea 06 fusionada).

## Objetivo

Atender los comentarios del responsable del proyecto tras probar la vista previa con los cuatro vehículos:

1. «La transformación con el acabado neón marea un poco.»
2. «El selector de acabados no queda claro: parece que eliges entre combinaciones de colores, pero son estilos distintos.»
3. «El sonido es malísimo, parece de broma, no impresiona y a veces se descuadra con el movimiento.»

## Alcance

### 1. Neón sin mareo

- Diagnosticar con medidas qué marea: candidatos son el parpadeo o pulso de las aristas y del entorno (rejilla, líneas de horizonte), la frecuencia de cambio de brillo, la combinación de cámara épica con rejilla en movimiento, la sacudida o el destello. Comparar con la referencia `docs/design/estilos/04-neon-sci-fi.html`.
- Corregir sin perder el carácter del acabado: limitar la frecuencia de parpadeo (sin cambios de luminancia de pantalla completa por encima de 3 por segundo, criterio WCAG 2.3.1), suavizar o fijar la rejilla durante la cámara épica, y reducir el contraste de los destellos en neón si es lo que molesta. Documentar qué se cambia y por qué.
- Con `prefers-reduced-motion` el neón no parpadea.

### 2. Selector de acabados comprensible

- El control debe leerse como «estilo visual», no como paleta: nombre visible de cada acabado (no solo al pasar el ratón), y una miniatura que represente el estilo (por ejemplo, un pequeño render o icono del vehículo con ese acabado, o una muestra de material) en lugar de dos colores en diagonal, que es lo que hoy se confunde con las paletas.
- Distinguirlo visualmente de las paletas rápidas y de las zonas de color (título de grupo «Estilo» o «Acabado» claro, separación).
- Mantener el atajo A, la accesibilidad (grupo de opciones con nombre) y el diseño de cristal de la maqueta. En móvil, encajar en la hoja plegable de la tarea 06.

### 3. Sonido que impresiona y va sincronizado

- Rehacer el diseño sonoro con Web Audio (sin archivos de audio de terceros; síntesis propia o buffers generados): capas para servos y engranajes, golpes metálicos con cuerpo grave al encajar cada grupo de piezas, un barrido o «subida» durante la cámara lenta, un impacto final con sub-grave y cola de reverberación (convolución con impulso generado), y una vuelta más corta.
- **Sincronización con el progreso real**: los eventos de sonido se disparan desde el `progress` de la animación (cruces de umbral de las ventanas de las piezas y de los tramos del ritmo), no desde temporizadores independientes. Con el reloj en tiempo real y fotogramas lentos, un evento no debe sonar antes de que se vea.
- Mezcla con compresor y limitador para que no sature; volumen razonable por defecto; el sonido sigue desactivado por defecto (requisito) y el `AudioContext` solo se crea al activarlo.
- Variación por acabado opcional y ligera (por ejemplo, timbre más metálico en metálico, más plástico en juguete), sin multiplicar el trabajo.

### 4. Centrado en móvil

El responsable nota en su iPhone que cada vehículo queda «un pelín hacia la derecha»: al acercar o alejar, la plataforma no queda centrada en la pantalla. La lente de la tarea 06 centra la caja del rig en horizontal (`shiftX`), que en la vista de tres cuartos no es simétrica respecto al punto de órbita. Centrar el punto de órbita (la plataforma) en horizontal dentro de la zona libre, manteniendo el ajuste vertical y la proporción, y comprobar que el vehículo sigue cabiendo en la vista por defecto.

## Criterios de aceptación

- **CA1** — G1–G4 en verde.
- **CA2** — Neón: medida antes y después de la variación de luminancia del lienzo por segundo durante la transformación (E2E o script), con la frecuencia de cambios grandes por debajo de 3/s después; capturas antes y después; nota visual de Testing.
- **CA3** — Selector: cada acabado muestra su nombre visible y una miniatura de estilo; axe sin violaciones `serious` ni `critical`; atajo A y bloqueo durante la transformación siguen funcionando (pruebas existentes en verde); capturas en escritorio y móvil.
- **CA4** — Sonido: pruebas unitarias del planificador de eventos (dado un `progress` que avanza, los eventos se emiten en orden, una sola vez y en el umbral correcto, también con saltos grandes de `progress`); E2E que instrumenta `AudioContext` y comprueba que no se crea antes de activarlo, que al transformar se programan los eventos y que cada evento ocurre después de que `progress` haya cruzado su umbral.
- **CA5** — Grabaciones: tres muestras de audio de la transformación (por ejemplo, coche low-poly, camión metálico y caza infernal) renderizadas con `OfflineAudioContext` a archivos WAV fuera del repositorio, para que el responsable las escuche.
- **CA6** — Sin regresiones: CI en verde.
- **CA7** — Centrado en móvil: E2E que mide la posición en pantalla del punto de órbita (centro de la plataforma) en Pixel 7 y 393×852 y exige que esté en el centro horizontal de la zona libre con una tolerancia con nombre; la prueba de proporción y la de encuadre siguen en verde.

## Directrices de Testing que aplican

G1–G10.

## Fuera de alcance

Nuevos acabados o vehículos; música de fondo.

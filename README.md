# MechaShift

Aplicación web en la que eliges un vehículo low-poly (coche, moto, camión o caza), le aplicas un acabado y unos colores y lo transformas en un robot en 3D con una animación cinematográfica. Con sesión iniciada puedes guardar tus combinaciones en un hangar personal de hasta 20 vehículos.

- **Producción**: <https://mechashift.vercel.app> (pública, sin registro para usarla; la cuenta solo hace falta para guardar).
- **Todo el 3D es procedural**: los vehículos y los robots son primitivas (cajas, cilindros, prismas y conos) descritas como datos; no hay modelos ni texturas descargadas. El sonido se sintetiza con Web Audio.

![Coche con el acabado low-poly plano en escritorio](docs/img/escritorio-vehiculo.jpg)

![Robot del coche con el acabado juguete de plástico en escritorio, con la telemetría y el dock](docs/img/escritorio-robot.jpg)

| Caza en móvil | Robot del camión en móvil | Hoja de acabado y colores |
|---|---|---|
| ![Caza con el acabado neón en un teléfono](docs/img/movil-vehiculo.jpg) | ![Robot del camión con el acabado infernal en un teléfono](docs/img/movil-robot.jpg) | ![Hoja de acabado, colores y paletas abierta en un teléfono](docs/img/movil-hoja.jpg) |

Las capturas son de la propia aplicación (build de producción en local, Chromium con WebGL por software).

## Qué se puede hacer

- **Cuatro vehículos**: coche, moto, camión y caza. Cada uno se transforma en robot y vuelve a su forma de vehículo.
- **Siete acabados**: low-poly plano, metálico pulido, cel-shading de cómic, neón sci-fi, juguete de plástico, mecha industrial e infernal. Cada uno tiene sus materiales, luces, entorno, efectos, piezas decorativas propias y su curva de frenado.
- **Colores**: cuatro zonas (carrocería, detalles, acento y luces u ojos), cada una con selector libre y campo hexadecimal, y ocho paletas rápidas. Se cambian en vivo, también durante la transformación.
- **Transformación con el ritmo «épico con cámara»**: unos 3,6 s, con la cámara rodeando al vehículo, cámara lenta mientras sube la cabeza y se encienden los ojos, destello y sacudida al encajar, y plano final en contrapicado frontal. La vuelta dura 1,8 s con el encuadre normal.
- **Sonido sintetizado** con Web Audio y sin archivos, con estructura de tráiler sobre el ritmo épico (sub-golpe y estruendo al arrancar, mecanismos pesados en estéreo mientras se mueven las piezas, golpes de impacto al encajar cada grupo, subida tensa en la cámara lenta, un instante de silencio y un «braam» grave con cola larga al encajar, y una vuelta más corta), con una identidad sonora propia para cada acabado, sincronizado con el progreso que se dibuja y desactivado al cargar.
- **Hangar** con sesión: guardar, listar, cargar y borrar hasta 20 combinaciones, con su contador de transformaciones.
- **Móvil**: barra compacta, hoja de acabado y colores, encuadre que respeta la barra y calidad gráfica reducida.
- **Accesibilidad**: todos los controles con nombre accesible, navegación completa por teclado y, con movimiento reducido, un fundido corto en lugar de la animación.

## Pantalla principal

Estudio 3D a pantalla completa con paneles de cristal neutro (maqueta `docs/design/web/05-hibrido-estudio-hud.html`). El color de acento de la interfaz sigue al acabado activo.

| Control | Atajo | Qué hace |
|---|---|---|
| Vehículo (Coche, Moto, Camión, Caza) | **1**–**4** | Cambia el vehículo en vivo, como vehículo o como robot; bloqueado mientras las piezas se mueven. `?vehicle=<id>` (`car`, `bike`, `truck` o `jet`) fija el vehículo inicial; uno desconocido cae en el coche. |
| Acabado (siete opciones) | **A** (siguiente) | Cambia el estilo visual en vivo, como vehículo o como robot; bloqueado mientras las piezas se mueven. Cada opción muestra su nombre y una miniatura del estilo (la misma pieza low-poly con el material de cada acabado sobre el fondo de su escena), para que no se confunda con las paletas, que son tiras de cuatro colores. Las flechas recorren las opciones. `?finish=<id>` fija el acabado inicial (`low-poly-plano`, `metalico-pulido`, `comic`, `neon`, `juguete`, `industrial` o `infernal`); uno desconocido cae en low-poly plano. |
| Colores (Carrocería, Detalles, Acento, Luces) | — | Abre el editor: selector de color y campo hexadecimal por zona (6 dígitos, mayúsculas o minúsculas, con o sin `#`; uno inválido no se aplica y muestra un error) y ocho paletas rápidas (Atardecer, Medianoche, Bosque, Polar, Lava, Pista, Arena y Ciber). Al cambiar de acabado se vuelve a sus colores por defecto. |
| Transformar / Volver | barra espaciadora | Transforma en robot o vuelve a vehículo. |
| Hangar | **G** | Abre el hangar y vuelve al taller. |
| ＋ Guardar | — | Guarda la combinación actual en el hangar. Sin sesión abre «Entra en tu hangar». |
| Sonido | **M** | Activa o desactiva el sonido. El `AudioContext` se crea al activarlo (ver «Sonido»). |

Los atajos no actúan mientras el foco está en un campo de texto o en un selector de color, ni detrás de una ventana modal; en el hangar solo actúa la **G**. La telemetría muestra el estado (Vehículo, Transformando, Robot, Volviendo; anunciado a los lectores de pantalla), las transformaciones completas de la sesión y el acabado.

Los avisos (vehículo guardado, cargado o borrado, sesión iniciada o cerrada) se anuncian con una región `aria-live` y se ven 5 s contados desde que se pintan en pantalla, no desde que se piden: en un dispositivo lento, con el hilo principal ocupado al cargar un vehículo, el aviso no caduca antes de verse (`src/lib/ui/notice.ts`).

### Qué tiñe cada zona en cada acabado

La zona **Luces** tiñe siempre los ojos del robot (y su luz) y los faros y pilotos del vehículo. Neumáticos y cristales llevan el color fijo del acabado.

| Acabado | Carrocería | Detalles | Acento | Luces |
|---|---|---|---|---|
| Low-poly plano | Color mate de la carrocería | Color mate de los detalles | Color mate del acento (llantas, aletas, cresta) | Faros, pilotos y ojos |
| Metálico pulido | Pintura metalizada con laca | Metal de los detalles | Molduras cromadas, radios y retrovisores | Faros, pilotos y ojos |
| Cel-shading de cómic | Tinta plana con sus tres tonos | Tinta plana de los detalles | Tinta plana del acento | Faros, pilotos y ojos |
| Neón sci-fi | Chapa de la carrocería y de las piezas de acento | Chapa de los detalles | Aristas de luz de la carrocería y los cristales (cian por defecto) | Faros, pilotos, ojos y aristas de luz de las piezas de acento (magenta por defecto) |
| Juguete de plástico | Plástico de la carrocería | Plástico de los detalles | Plástico del acento (pivotes, tornillos, llantas) | Faros, pilotos y ojos |
| Mecha industrial | Chapa desgastada | Metal de las placas de blindaje y detalles | Franjas claras de las rayas de peligro (amarillo por defecto) | Faros, barra de focos, pilotos y ojos |
| Infernal | Roca (las grietas incandescentes se mantienen) | Metal oscuro de los detalles | Brillo de la lava (cuernos, púas, llantas) sobre su base oscura | Faros, pilotos y ojos |

### Móvil

En pantallas compactas (hasta 720 px de ancho, o hasta 500 px de alto, como un teléfono en horizontal; `COMPACT_LAYOUT_QUERY` en `src/components/scene/client-flags.ts`) la interfaz sigue la vista «Móvil» de la maqueta 05, con una barra inferior más baja para no tapar el vehículo:

- **Barra compacta**: el selector de vehículo y, debajo, el acabado activo, «Colores», Transformar/Volver y Guardar. En horizontal, todo en una sola fila y la telemetría en la fila de la cabecera.
- **Hoja de acabado y colores**: se abre al tocar el acabado activo o «Colores», justo encima de la barra, con los siete acabados (miniatura y nombre, en dos filas), las cuatro zonas (selector y hexadecimal) y las paletas. Se cierra al tocar fuera, con Escape, con su botón o al transformar; el foco vuelve al acceso que la abrió. Es un diálogo no modal con nombre («Acabado y colores») y respeta el área segura del teléfono (`env(safe-area-inset-*)`). En vertical tapa la fila de vehículos, que se oculta mientras la hoja está abierta (se cierra con un toque); en horizontal se abre a la derecha y la fila sigue a la vista.
- **Encuadre**: la barra y la telemetría tapan parte del lienzo. El rig se encaja en la zona que queda libre entre las dos con un ajuste de la proyección («lente»: zoom y desplazamiento del centro óptico de la cámara, `src/lib/scene/framing.ts`), sin mover la cámara: la órbita del usuario, la trayectoria épica y el giro automático son los de siempre. La lente solo acerca o aleja y desplaza la imagen; conserva la proporción del lienzo (las ruedas siguen redondas), también al girar el teléfono o cuando aparece la barra del navegador. Se calcula con el alto real de la barra (medido en la página) para la **vista por defecto**, por decisión del responsable del proyecto: el vehículo con la cámara inicial y el robot con el plano final épico, centrados en la zona libre y tan grandes como quepan (como mucho, el tamaño del diseño). A lo ancho no se desplaza la imagen: el centro de la plataforma (el eje de la órbita) queda siempre en el centro horizontal de la zona libre, y el rig, que en la vista de tres cuartos no es simétrico respecto a ese eje, cabe con el lado más alejado; antes se centraba la caja del rig y la plataforma quedaba algo a la derecha. Si el usuario gira la cámara, o la gira el giro automático, el camión o el caza de costado pueden salirse un poco por los lados. Durante la transformación se pasa de la lente de vehículo a la de robot con el mismo factor que el encuadre. En escritorio no hay lente: la proyección es la del diseño. Con `?debug=1&lens=0` se quita la lente, para comparar.

### Calidad adaptable

| Criterio (`src/lib/scene/quality.ts`) | Efecto |
|---|---|
| Puntero táctil (`pointer: coarse`) o lado corto de la ventana menor de 600 px | Calidad `low` (`data-quality`): resplandor (bloom) a media resolución, la mitad de partículas de fuego y polvo, mapas de sombra de 1024 px en lugar de 2048 y el contorno de tinta del cómic más fino (0,003 en lugar de 0,0045) y solo en la malla principal de cada pieza, sin los detalles decorativos ni la peana. |
| Puntero táctil o lado corto menor de 768 px | Densidad de píxeles del lienzo limitada a 1,5 (2 en pantallas grandes). Un Pixel 7 (densidad 2,625) dibuja unos 618 × 1258 px en lugar de unos 1080 × 2200. |
| Escritorio (ratón y ventana grande) | Calidad `high`, sin cambios. |

La transformación dura siempre lo mismo en tiempo real (unos 3,6 s de ida y 1,8 s de vuelta) aunque el dispositivo dibuje pocos fotogramas por segundo: salta fotogramas en lugar de estirarse (`gsap.ticker.lagSmoothing(0)`). Con `?debug=1&quality=low` o `&quality=high` se fuerza el nivel, para comparar el coste de los efectos.

## Cómo funciona

### Rigs como datos

Cada vehículo es un rig (`src/lib/rigs/{car,bike,truck,jet}.ts`): una lista de piezas, cada una con sus primitivas, su ranura de color (`primary`, `secondary`, `accent`, `glow`, `eyes`, `tire`, `glass`), su pose de vehículo, su pose de robot y su ventana temporal `[t0, t1]` dentro de la transformación. La pose de cada pieza en cada fotograma es una función pura, `poseAt(part, progress)` (`src/lib/rigs/pose.ts`): `progress = 0` es el vehículo y `progress = 1` el robot, sin estado ni aleatoriedad. Las piezas laterales se definen para un lado y se reflejan.

- **Coche**: el de las referencias de diseño.
- **Moto**: deportiva carenada que se convierte en un robot corredor, el más esbelto. La rueda trasera pasa a escudo y la delantera a un aro detrás de la cabeza.
- **Camión**: camión rígido de cabina avanzada con caja de carga; el robot más alto y ancho. La cabina se vuelca y es el pecho, y la caja forma la mochila y las hombreras.
- **Caza**: caza genérico de ala en delta con canards y dos derivas; el robot más anguloso. Las toberas son las botas y las alas quedan a la espalda, abiertas en V.

Cada rig declara también su cabeza (para los ojos y su luz), las articulaciones donde saltan chispas al encajar y su escala de encuadre (`cameraScale`), que aleja la cámara épica con los robots más grandes. Al cambiar de vehículo se liberan las geometrías y los materiales del anterior.

### Una línea de tiempo y el ritmo épico

GSAP anima un único valor `progress` de 0 a 1 (`src/components/scene/transform-controller.ts`); todas las piezas leen ese valor. El ritmo épico (`src/lib/rhythm/epic.ts`, trasladado de `docs/design/ritmos/03-epico-camara.html`) define la duración, el remapeo del tiempo (rápido hasta que el cuerpo está montado, cámara lenta mientras sube la cabeza y se encienden los ojos, y cierre), la trayectoria de la cámara, el destello y la sacudida. El director de la escena (`src/components/scene/scene-director.ts`) hace cada fotograma: poses, ojos, cámara, chispas, entorno del acabado y render.

El contenedor de la escena expone el estado en `data-transform-state` (`vehicle | transforming | robot | reverting`), además de `data-vehicle`, `data-finish`, `data-colors`, `data-quality`, `data-layout` (`full` o `compact`), `data-view`, `data-garage` y `data-garage-active`; las pruebas E2E dependen de ellos. Con `prefers-reduced-motion`, la transformación es un fundido corto, sin sacudida ni destello.

### Acabados

Cada acabado (`src/lib/finishes/`) es un objeto de datos con la fábrica de materiales por ranura, las luces, el entorno (fondo, suelo, decorado y partículas), el postproceso (resplandor o contorno de tinta, solo en los acabados que lo necesitan), el kit de piezas decorativas para cada vehículo y la curva de frenado de las piezas. Un acabado nuevo no requiere cambios en los rigs. Los colores del usuario se aplican sobre los materiales existentes (`MaterialSet.setColors`), sin crearlos de nuevo.

**Neón sin mareo.** El neón de la referencia (estela larga, suelo muy pulido, rejilla que se desplaza, anillo que pulsa y destello blanco) mareaba con la cámara épica: entre 0,5 y 1,5 s la estela dejaba decenas de copias de las piezas y los brillos del suelo barrían la pantalla. Se midió con una captura por fotograma dibujado y el criterio de destello de WCAG 2.3.1 (`tests/e2e/neon-parpadeo.spec.ts`): con la referencia, 2 cambios grandes de luminancia por segundo en la pantalla completa, 4 en la peor de nueve zonas y saltos de una zona de 0,35–0,36 entre dos fotogramas; con la corrección, 0, 2 en escritorio y 2–3 en móvil según el ángulo de partida (3 en el CI) y 0,05–0,06. Se calmó sin perder el carácter: estela corta (0,45 por fotograma en lugar de 0,8), suelo, chapa y cristales menos pulidos, rejilla quieta y anillo sin pulso mientras las piezas se mueven, resplandor más bajo y más ancho (el halo de las aristas del pecho parpadeaba en la cámara lenta), anillo de escaneo más tenue y un destello frío y suave al encajar (`effects.flash` del acabado). Con movimiento reducido, ni estela ni rejilla en movimiento ni pulso. El detalle y las medidas están en `src/lib/finishes/neon.ts`.

### Sonido

Todo se sintetiza con Web Audio (`src/lib/audio/`), sin archivos: osciladores, ruido, chasquidos y crepitar generados, filtros y una reverberación por convolución con un impulso generado (unos 2,7 s). Diseño de tráiler cinematográfico, propio: no imita el sonido característico de ninguna franquicia (no hay ráfagas de chasquidos ascendentes). El cuerpo va en graves, y los momentos fuertes llevan capas saturadas de medios (300 Hz–1,5 kHz) para que se oigan en el altavoz de un teléfono, con poca energía por encima de 2–3 kHz (paso bajo por acabado, presencia de +4 dB a 800 Hz y estante de −4 dB a 2,5 kHz en la mezcla). La mezcla pasa por un compresor suave, un limitador y un recorte suave; el «braam» queda en unos −14 dBFS eficaces y el movimiento de las piezas, unos 6–9 dB por debajo.

- **Partitura como datos** (`cues.ts`): cada suceso tiene un umbral de `progress` y un sentido. En la ida: arranque (sub-golpe de 50 a 30 Hz con su pegada en medios y un estruendo metálico ancho a los dos lados); por cada grupo de piezas que arranca, mecanismos pesados (placas de acero que se deslizan, hidráulica, las texturas del acabado) en la posición estéreo de sus piezas (`piecePan`, según su posición lateral), y microgolpes (cerrojos, engranajes grandes) que son sucesos con su propio umbral, repartido al azar con semilla dentro del tramo de su grupo: suenan cuando el progreso dibujado los cruza, como todo lo demás, y nada se programa por adelantado; por cada grupo que encaja, un golpe de impacto; durante la cámara lenta, una subida (ruido filtrado que sube, un tono grave que se tensa y la reverberación creciendo) con el resto a menos volumen; el encendido grave de los ojos; un silencio dramático (`hush`, 0,13 s antes del encaje, que baja el cambio en curso y la reverberación a casi nada); y el «braam» final (sub-golpe, pila de sierras graves desafinada y saturada a los dos lados, gruñido de medios, choque metálico y cola larga). La vuelta, más corta: escape al soltar, mecanismos, asentamientos y aterrizaje. Con movimiento reducido, un solo sonido suave. Los grupos salen de las ventanas del rig: los umbrales a menos de 0,14 s suenan como uno.
- **Sincronizado con lo que se ve** (`tracker.ts` y `director.ts`): los sucesos suenan cuando el progreso del fotograma dibujado cruza su umbral, no con temporizadores propios. Con fotogramas lentos, un salto grande hace sonar en orden todos los que ha cruzado, nunca antes de verse.
- **Golpes de impacto, no notas.** Cada encaje es un transitorio de ruido muy corto, un cuerpo grave (40–120 Hz) con caída de tono y un «clunk» de medios con resonancias inarmónicas muy amortiguadas (menos de 0,25 s), saturado; sin parciales afinados. Varía con semilla en cada encaje (cuerpo, filtros y nivel) y sigue la ley de masa: los grupos más pesados, más graves y fuertes. El registro de los grupos no forma escala.
- **Una paleta sonora por acabado** (`timbre.ts`), como color sobre la estructura común: material del golpe (resina o madera dura, acero pesado, golpe seco de dibujos animados, impacto sintético filtrado, plástico grueso, martillo sobre hierro, roca), texturas de movimiento (aire y pistón; motor grande, roce y engranaje lento; barridos de aire; barrido de filtro analógico y pulso; trinquete de cuerda a ritmo constante; hidráulica, neumático y cadena; rugido de fuego y crepitar), sala (casi seca en low-poly, cómic y juguete; amplia en metálico, industrial e infernal), registro y escala (el juguete y el cómic, algo más ligeros). La banda del clunk de cada material también colorea el estruendo del arranque y el choque del encaje final. Al cambiar de acabado suena un golpe corto de su material.
- **Grabaciones**: `npm run audio:render -- --out <carpeta>` graba con `OfflineAudioContext` (las mismas voces, mezcla e instantes, simulando 60 fotogramas por segundo) un ciclo completo de los siete acabados con el coche y del camión metálico y el caza infernal a WAV, para escucharlo sin abrir la aplicación.

### Hangar y Supabase

- **Autenticación** con correo y contraseña (`@supabase/ssr`). Registro abierto sin confirmación por correo.
- **Tabla** `public.garage_vehicles` (migración en `supabase/migrations/`) con RLS activada y cuatro políticas (select, insert, update y delete) `to authenticated` con `(select auth.uid()) = user_id`, sin permisos para `anon`. La seguridad está en la base de datos, no en el cliente.
- **Límite de 20 vehículos** por usuario con un trigger seguro frente a inserciones simultáneas (error `MS020` / `garage_limit_reached`).
- **Contador**: la RPC `increment_transform(vehicle_id)` con `security invoker` suma una transformación al completar la ida de un vehículo cargado del hangar (o recién guardado). Solo cuenta si el taller muestra exactamente esa combinación.
- **Miniaturas**: la silueta vectorial del vehículo pintada con sus cuatro colores sobre el fondo del acabado. No se capturan del lienzo ni se suben imágenes.
- **Sin configuración de Supabase** la aplicación compila y funciona igual; Entrar y Guardar muestran el aviso «Hangar no disponible».
- **Riesgo aceptado**: la tabla concede `update` a `authenticated`, así que un usuario puede cambiar el contador de sus propios vehículos con una llamada directa a la API. Solo afecta a sus datos; RLS impide tocar los de otros.

La aplicación solo usa la URL del proyecto y la clave publicable. Nunca la clave secreta.

## Diagnóstico

Añade `?debug=1` a la URL (también en producción) para ver un deslizador del progreso de la transformación, los ejes de cada pieza (se ocultan con la casilla «Ejes de las piezas»), los recursos de GPU vivos (geometrías, texturas y programas, para vigilar fugas), el coste del último fotograma (llamadas de dibujo y triángulos) y el encuadre del rig (su caja proyectada en el lienzo, en fracciones de 0 a 1 desde arriba y desde la izquierda, con el progreso del fotograma medido y un número de muestra) y, en los atributos `data-platform-x` y `data-platform-y`, el centro de la plataforma en pantalla. Cada suceso de sonido que suena se publica además como evento `mechashift:sound` de `window` (identificador, umbral, sentido, progreso dibujado y hora de audio), para comprobar que no se adelanta a la imagen. En este modo la cámara no gira sola, el robot no se balancea y el entorno no se anima, de modo que las capturas solo dependen de las poses; al mover el deslizador la cámara pasa al encuadre de robot y se queda fija; y el lienzo conserva su búfer de dibujo (`preserveDrawingBuffer`) para que las pruebas puedan leer sus píxeles.

## Ejecutarlo en local

Requisitos: Node.js 24 (ver `.nvmrc`) y npm 11.

```bash
npm ci
cp .env.example .env.local        # rellena las variables públicas de Supabase (sin ellas no hay hangar)
npm run dev                       # http://localhost:3000
```

Variables de entorno (por su nombre; los valores no van en el repositorio y `.env*` está ignorado por git):

| Variable | Dónde | Para qué |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Aplicación (y Vercel) | URL del proyecto de Supabase. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Aplicación (y Vercel) | Clave publicable del proyecto. |
| `E2E_USER_EMAIL`, `E2E_USER_PASSWORD` | Solo pruebas | Usuario de las E2E del hangar con sesión. |
| `RLS_USER_A_EMAIL`, `RLS_USER_A_PASSWORD`, `RLS_USER_B_EMAIL`, `RLS_USER_B_PASSWORD` | Solo pruebas | Dos usuarios para la prueba de RLS. |

Fuentes de la maqueta (Space Grotesk, Inter y JetBrains Mono) servidas por la propia aplicación desde los paquetes de Fontsource: ni el build ni la página dependen de red.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo. |
| `npm run typecheck` | Comprueba los tipos con `tsc --noEmit` (TypeScript estricto). |
| `npm run lint` | ESLint sobre todo el proyecto, sin avisos permitidos (`--max-warnings=0`). |
| `npm test` | Pruebas unitarias con Vitest. |
| `npm run test:rls` | Prueba de RLS contra el proyecto real de Supabase con dos usuarios (ver «Pruebas»). |
| `npm run build` | Build de producción con `next build`. |
| `npm run start` | Sirve el build de producción. |
| `npm run e2e` | Pruebas E2E con Playwright en escritorio y móvil emulado. Si `BASE_URL` está definida, prueba esa URL; si no, construye y arranca el servidor de producción local en el puerto 3100 (y lo reutiliza si ya está en marcha: debe estar construido con las mismas variables que la prueba). |
| `npm run e2e:prod` | El subconjunto de las E2E marcado como `@produccion`, contra `BASE_URL` o, si no está definida, contra el despliegue de producción. |
| `npm run audio:render -- --out <carpeta> [--hits]` | Con `--hits`, graba solo encajes aislados de cada acabado (`encajes-<acabado>.wav`, tres pesos), para medir lo afinados que son. Sin él, graba el sonido de un ciclo completo (los siete acabados con el coche, el camión metálico y el caza infernal) a WAV con `OfflineAudioContext` (Chromium sin interfaz), e imprime el pico y el nivel eficaz de cada una. |

## Pruebas

### Unitarias (Vitest)

`npm test` cubre la lógica pura: para cada rig, que cada pieza tiene pose de vehículo y de robot, que `poseAt` en 0 y en 1 da esas poses, que no hay `NaN` ni infinitos en un barrido de 0 a 1 y que las ventanas están dentro de `[0, 1]`; el remapeo del ritmo épico (monótono, de 0 a 0 y de 1 a 1); la validación de colores y del esquema del hangar; los acabados y sus kits; el encuadre y la lente de móvil (también con los rigs reales: el vehículo y el robot caben en la zona visible de un teléfono, y la cámara conserva el aspect del lienzo, también al redimensionar); la calidad adaptable; el tiempo de los avisos; el sonido (partitura con el silencio dramático y la cámara lenta, encajes sin parciales afinados, planificador de sucesos también con saltos grandes, ciclo simulado a 60, 12 y 2 fotogramas por segundo sin adelantarse a la imagen, y motor con un `AudioContext` simulado); la calma del neón; y el director de la escena (la cámara épica termina en su plano final aunque la ida no dibuje fotogramas).

### E2E (Playwright)

`npm run e2e` prueba la aplicación en Chromium sin interfaz con WebGL por software (SwiftShader, habilitado de forma explícita en `playwright.config.ts`), en tres proyectos: `escritorio`, `escritorio-real` (pruebas finas a tamaño real) y `movil` (Pixel 7 emulado, táctil). Las comprobaciones visuales son diferencias de píxeles entre capturas del lienzo (vehículo frente a robot, dos momentos de la animación, un color o un acabado distintos), nunca comparaciones con una imagen de referencia, porque el render cambia según la GPU. Las pruebas comprueban también que no hay errores en la consola del navegador.

| Archivo | Qué comprueba |
|---|---|
| `transform.spec.ts` | WebGL 2 y contenido en el lienzo; transformación con el botón y con la barra espaciadora, con la duración del ritmo épico; vehículo y robot distintos; deslizador de diagnóstico; movimiento reducido (escritorio y móvil). |
| `acabados.spec.ts`, `acabados-movil.spec.ts` | Los siete acabados en escritorio (capturas, redibujado limpio del cómic, recursos de GPU liberados al cambiar, axe) y tres en móvil con la calidad reducida. |
| `moto-*.spec.ts`, `camion-caza-*.spec.ts` | Cada vehículo con los siete acabados (transformación con capturas, colores por zona) y, en móvil, con tres. |
| `colores-escritorio.spec.ts`, `interfaz-escritorio.spec.ts` | Colores por zona y paletas; atajos; validación del hexadecimal; telemetría; sonido con Web Audio; acento de la interfaz. |
| `interfaz-movil.spec.ts`, `hoja-movil.spec.ts` | Barra compacta (controles esenciales a la vista, alto máximo de la barra) y hoja de acabado y colores: abrirla, cambiar acabado, color y paleta, y cerrarla al tocar fuera, con Escape y al transformar, con el foco de vuelta al acceso que la abrió; axe con la hoja abierta y cerrada. |
| `encuadre-movil.spec.ts` | En el Pixel 7 y en un teléfono de 360 × 740, con la vista por defecto, los cuatro vehículos en pose de vehículo y su robot con la cámara épica final caben entre la telemetría y la barra, con margen. Se mide con la caja del rig que publica el diagnóstico (muestras frescas), no con píxeles. |
| `centrado-movil.spec.ts` | En el Pixel 7 y en 393 × 852, los cuatro vehículos como vehículo y como robot: el centro de la plataforma (que publica el diagnóstico, proyectado con la cámara y la lente reales) queda en el centro horizontal de la zona libre, con una tolerancia de 0,005 del ancho. |
| `neon-parpadeo.spec.ts` | Neón: la ida capturada en cada fotograma dibujado (reloj de la página detenido desde la carga y avanzado por la prueba fotograma a fotograma, con la ida siempre en el mismo fotograma desde la carga y la GPU sincronizada antes de cada captura, para que la medida sea repetible), con menos de 3 cambios grandes de luminancia por segundo en la pantalla completa (criterio de WCAG 2.3.1), como mucho 3 en la peor de nueve zonas y ningún salto de una zona mayor que 0,15 entre dos fotogramas; con movimiento reducido, el entorno quieto. Escritorio y móvil. |
| `encajes-escritorio.spec.ts` | Los encajes son impactos, no notas: graba con `OfflineAudioContext`, con el código de audio de la aplicación, todos los encajes reales de cada acabado (los de la ida y los asentamientos de la vuelta de los cuatro vehículos, 53 por acabado, con sus pesos, registros y semillas) y exige que en ninguno la energía de sus medios (300 Hz–4 kHz) en sus 5 picos más fuertes pase del 50 % (las medias quedan entre el 29 y el 31 %, y el peor encaje de cada acabado, entre el 34 y el 41 %; con los filtros a Q 60, un golpe que resuena como una lámina, el 69 % de media y hasta el 80 %). No necesita la aplicación ni WebGL. |
| `sonido.spec.ts` | Web Audio instrumentado: sin `AudioContext` hasta activar el sonido; al transformar y volver, cada suceso suena una vez, en orden y con la barra de progreso ya más allá de su umbral, y ninguna fuente empieza antes de ahora. Escritorio y móvil. |
| `proporcion-movil.spec.ts` | La lente no deforma: la proporción ancho/alto en píxeles del rig con lente es la de la misma escena sin lente (`lens=0`), en vertical, en horizontal y tras redimensionar la ventana. |
| `horizontal-movil.spec.ts` | Pixel 7 en horizontal: sin desplazamiento horizontal, controles a la vista, el camión entero por encima de la barra, la hoja dentro de la pantalla y la transformación completa. |
| `a11y.spec.ts` | axe sin violaciones `serious` ni `critical` (vehículo, robot, tres acabados, editor o hoja abiertos), nombre accesible en todos los controles y recorrido completo con el teclado con el foco visible. |
| `hangar-sin-sesion.spec.ts` | Hangar e inicio de sesión sin sesión, con y sin Supabase; teclado y foco en las ventanas; axe. |
| `hangar.spec.ts` | Hangar con sesión contra el proyecto real (solo con las variables de Supabase y del usuario de las E2E; si faltan, se omite con un mensaje): guardar con nombre con acentos, recargar, cargar, contar la transformación y borrar. Borra lo que crea (prefijo `E2E `). |

**Contra producción.** `npm run e2e:prod` ejecuta el subconjunto marcado con `@produccion` (`tests/e2e/utils/production.ts`) en escritorio y en móvil: carga sin errores de consola, los cuatro vehículos se transforman y vuelven con el acabado por defecto, un cambio de colores con paleta, el hangar con sesión (guardar, recargar, cargar y borrar) y axe. Sin `BASE_URL` prueba `https://mechashift.vercel.app`; con `BASE_URL` prueba esa URL (por ejemplo, una vista previa o un build local). Necesita las variables del usuario de las E2E para la prueba del hangar, que deja su hangar como estaba (vacío).

### RLS

`npm run test:rls` (Vitest, separado de `npm test`) inicia sesión con dos usuarios de prueba contra el proyecto real y comprueba que el usuario B no puede leer, modificar ni borrar los vehículos del usuario A. Necesita las variables públicas de Supabase y las de los dos usuarios; si falta alguna, se omite y lo avisa. Borra los datos que crea (prefijo `RLS `). La migración también tiene un banco de pruebas SQL con Docker que no toca ningún proyecto: ver `supabase/tests/README.md`.

### Pruebas E2E: resolución y tiempos

Con WebGL por software (SwiftShader) el coste de cada fotograma crece con los píxeles del lienzo. Para que la suite tarde menos, las pruebas emulan un navegador con menor densidad de píxeles (`deviceScaleFactor` en `playwright.config.ts`); la aplicación no cambia ni sabe que la prueban: lee `window.devicePixelRatio` como en cualquier navegador y renderiza su lienzo con esa densidad. La ventana en píxeles CSS es la de siempre, así que la maquetación, el encuadre y el nivel de calidad de los efectos no cambian.

| Proyecto | Ventana (px CSS) | Densidad | Lienzo (px) | Pruebas |
|---|---|---|---|---|
| `escritorio` | 1280 × 720 | 0,5 | 640 × 360 | Todas las de escritorio salvo las de tamaño real |
| `escritorio-real` | 1280 × 720 | 1 | 1280 × 720 | Las de la etiqueta `@tamano-real` (lista en `playwright.config.ts`) |
| `movil` (Pixel 7) | 412 × 839 | 0,75 | 309 × 629 | Todas las de móvil (las de encuadre y horizontal cambian la ventana a 360 × 740 y 863 × 360) |

A tamaño real quedan las pruebas finas, que dependen de pocos píxeles: las cuatro zonas de color de cada vehículo con el acabado low-poly (la zona Luces en vehículo son unos pocos píxeles), el contorno del cómic que se redibuja limpio (`autoClear`) y el encuadre de la cámara épica por arriba del camión y del caza. También la prueba del hangar con sesión que comprueba el aviso «cargado en el taller», por un efecto de la densidad 0,5 en SwiftShader (detalle en el comentario de la configuración). Cada prueba con capturas anota el tamaño del lienzo y comprueba que corresponde a su proyecto.

Umbrales de píxeles a la nueva resolución (medidos en Windows con SwiftShader, mínimo de todas las pruebas que usan cada umbral; capturas reescaladas a 256 px de ancho):

| Umbral | Valor | Antes (CI, tamaño real) | Ahora, resolución reducida | Ahora, tamaño real | Margen |
|---|---|---|---|---|---|
| `MIN_NON_UNIFORM_RATIO` (lienzo con contenido) | > 0,05 | 0,2101 | 0,2186 | 0,2173 | ×4,3 |
| `MIN_STATE_DIFF_RATIO` (vehículo frente a robot, también con la misma cámara y con los ojos apagados) | > 0,05 | 0,1038 | 0,1120 | 0,1657 | ×2,2 |
| `MIN_ANIMATION_DIFF_RATIO` (dos capturas de la ida) | > 0,01 | 0,3076 | 0,3214 | 0,3297 | ×32 |
| `MAX_REDRAW_DIFF_RATIO` (robot redibujado tras pasar por vehículo) | < 0,01 | 0,0000 | 0,0000 | 0,0000 | — |
| `MIN_FINISH_DIFF_RATIO` (dos acabados distintos) | > 0,2 | 0,5857 | 0,5888 | — | ×2,9 |
| `MIN_ZONE_DIFF_RATIO` (cambio de una zona de color; el mínimo es Luces en vehículo) | > 0,0008 | 0,0013 | 0,0015 | 0,0013 | ×1,6 (real) y ×1,9 (reducida) |
| `MAX_NOISE_DIFF_RATIO` (dos capturas quietas sin cambios) | ≤ 0,0002 | 0,0000 | 0,0000 | 0,0000 | — |
| `MIN_PALETTE_DIFF_RATIO` (paleta) | > 0,01 | 0,0515 | 0,0540 | — | ×5,4 |
| `MIN_TOP_MARGIN` (robot por debajo del borde superior) | > 0,02 | camión 0,063, caza 0,043; móvil 0,194–0,254 | móvil 0,194–0,254 | camión 0,063, caza 0,043 | ×2,1 (caza) |

Ningún umbral cambia. El encuadre (`MIN_TOP_MARGIN`) se mide con la caja del rig proyectada, no con píxeles, y da los mismos valores a cualquier resolución. Los valores de móvil de esta tabla son los de la tarea 05c, antes de la barra compacta y de la lente de móvil (tarea 06), que bajan el robot a la zona entre la telemetría y la barra.

Tiempo de la suite E2E en el CI (suma de las duraciones de todas las pruebas y fragmento más largo):

| | Fragmentos | Suite (suma de pruebas) | Fragmento más largo | Fuente |
|---|---|---|---|---|
| Antes (tarea 05b) | 20 | 91,8 min | 14 min 50 s de trabajo (7/20, con 13,7 min de pruebas) | CI, ejecución `47028099606`, intento 2 |
| Después, estimación | 22 | unos 55 min | unos 6,6 min de pruebas (más ~1,2 min de preparación del trabajo) | Duración de cada prueba en el CI de la 05b por la razón medida en WSL (abajo) |
| Después, medido con apt (histórico) | 22 | 48,6 min | 14 min 57 s de trabajo (14/22): 10 min 55 s instalando dependencias con apt y 3,4 min de pruebas. Sin ese paso, el más largo es el 8/22: 6 min 15 s de trabajo y 5,3 min de pruebas | CI, ejecución `47054680091` (commit `2ead746`) |
| Después, medido (configuración entregada) | 22 | 49,5 min (intento 2) | 8/22: 5 min 39 s de trabajo en el intento 1 y 6 min 43 s en el intento 2. Sin paso de instalación de dependencias; el contenedor tarda unos 30 s en iniciarse | CI, ejecución `47059434763` (commit `3390fdb`), imagen de Playwright, intentos 1 y 2 |

En la ejecución histórica `47054680091`, el paso lento del fragmento 14/22 fue la instalación de las dependencias del sistema de Chromium (`playwright install --with-deps`): bajó 35,1 MB a 55,3 kB/s desde el espejo de Ubuntu del ejecutor; en los otros 21 fragmentos tardó 17–51 s. Desde entonces los trabajos E2E se ejecutan en la imagen oficial de Playwright (`mcr.microsoft.com/playwright`, misma versión que `@playwright/test`), que ya trae Chromium y sus dependencias, y ese paso desaparece: es la configuración medida en `47059434763`.

Medida en WSL (Ubuntu, 4 CPU con `taskset`, como el CI, sin variables de Supabase) de un subconjunto representativo, el mismo antes y después: `acabados.spec.ts` (20 pruebas de escritorio), `colores-escritorio.spec.ts` (7) y `moto-movil.spec.ts` (3).

| Subconjunto (30 pruebas) | Antes | Después | Cambio |
|---|---|---|---|
| Suma de las pruebas | 26,1 min | 15,2 min | −42 % |
| Acabados: transformación con capturas (6 a resolución reducida) | 44,8–102,6 s | 28,3–64,7 s | ×0,50–0,75 |
| Colores por zona (6 a resolución reducida) | 36,4–130,0 s | 23,7–56,2 s | ×0,34–0,70 |
| Pruebas a tamaño real (cómic y colores low-poly) | 35,3 y 40,7 s | 33,1 y 39,6 s | ×0,94–0,97 |
| Móvil (moto, 3 acabados) | 14,2–19,8 s | 12,6–13,3 s | ×0,63–0,93 |

## Integración continua y despliegue

- **CI** (GitHub Actions, `.github/workflows/ci.yml`), en cada push y pull request: tipos, lint, pruebas unitarias y build; la suite E2E completa repartida en 22 fragmentos en paralelo (sin variables de Supabase: las pruebas con sesión se omiten); y gitleaks sobre todo el historial.
- **Despliegue** en Vercel, enlazado a la rama `main`: cada fusión en `main` se despliega sola en producción. En Vercel solo están las dos variables públicas de Supabase.
- **Ramas**: una por tarea (`tarea/NN-nombre`), fusionada en `main` con merge commit cuando la revisión y el CI están en verde.

## Flujo de trabajo con agentes

El proyecto se ha desarrollado con Claude Code y tres papeles, definidos en el repositorio:

- **Orquestador** (`CLAUDE.md`): no programa. Divide el trabajo en tareas pequeñas con criterios de aceptación observables (`docs/agents/tasks/NN-*.md`), reparte el trabajo y decide cuándo una tarea está terminada.
- **Develop** (`.claude/agents/develop.md`): implementa la tarea con sus pruebas y entrega el resultado de typecheck, lint, build y pruebas.
- **Testing** (`.claude/agents/testing.md`): verifica la entrega contra diez directrices numeradas (G1–G10: tipos, lint, build, unitarias, comportamiento en el navegador, secretos, seguridad de datos, accesibilidad, sin marcas y criterios con evidencia), comprueba que sus comprobaciones son capaces de fallar con mutaciones en una copia del proyecto y escribe un informe `PASS` o `FAIL` en `docs/agents/reviews/NN-rM.md`.

Si Testing emite `FAIL`, Develop corrige en la ronda siguiente; como mucho tres rondas por tarea antes de escalar al responsable del proyecto. Una tarea solo se cierra con `PASS`. `docs/agents/LOG.md` registra cada ronda con su veredicto y su informe, incluidos los ciclos reales `FAIL → corrección → PASS`. Las decisiones de diseño (acabados, ritmo e interfaz) están en `docs/design/` y son la especificación visual.

## Limitaciones conocidas

- **Solo probado en Chromium**, y con WebGL por software en las pruebas automáticas. El rendimiento en GPU reales y en teléfonos reales no está medido en el CI; la calidad reducida y el límite de densidad de píxeles se basan en el tamaño de la pantalla y el tipo de puntero, no en una medida del dispositivo.
- **Encuadre en móvil para la vista por defecto**: el rig cabe con la cámara inicial y con el plano final del robot. Al girar la cámara (a mano o con el giro automático), tras una vuelta (la cámara queda más cerca) o al acercarla con los dedos, el camión o el caza pueden salirse un poco de la zona visible.
- **Ventanas de escritorio bajas**: una ventana de 500 px de alto o menos usa el diseño compacto de móvil, a propósito: el dock y el selector lateral de escritorio no caben en ese alto.
- **La hoja de acabado y colores tapa el vehículo** mientras está abierta en teléfonos pequeños y en horizontal (en horizontal se desplaza por dentro); se cierra al tocar la escena o al transformar.
- **Sin confirmación por correo** en el registro, por decisión de producto; cualquiera puede crear una cuenta.
- **Contador de transformaciones** editable por su propio dueño con una llamada directa a la API (ver «Hangar y Supabase»).
- **Diagnóstico en producción**: `?debug=1` está disponible para cualquiera, por diseño; solo muestra datos de la propia escena.

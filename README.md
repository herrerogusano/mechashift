# MechaShift

Aplicación web en la que eliges un vehículo low-poly (coche, moto, camión o caza), le aplicas un acabado y unos colores y lo transformas en un robot en 3D con una animación cinematográfica. Con sesión iniciada puedes guardar tus combinaciones en un hangar personal.

> Versión en desarrollo: de momento la página principal muestra el coche y la moto y su transformación en robot, con siete acabados, colores por zona, paletas, telemetría, sonido y el hangar con sesión (Supabase). El camión y el caza llegarán en las próximas tareas. El README completo llegará con el despliegue.

## Pantalla principal

Estudio 3D a pantalla completa con paneles de cristal neutro (maqueta `docs/design/web/05-hibrido-estudio-hud.html`). El color de acento de la interfaz sigue al acabado activo.

| Control | Atajo | Qué hace |
|---|---|---|
| Vehículo (Coche, Moto, Camión, Caza) | **1**–**4** | Cambia el vehículo en vivo, como vehículo o como robot; bloqueado mientras las piezas se mueven (como el acabado). De momento coche y moto: el camión y el caza aparecen desactivados («Próximamente») hasta que se registre su rig en `src/lib/vehicles.ts`. `?vehicle=<id>` (`car` o `bike`) fija el vehículo inicial; uno desconocido o sin rig cae en el coche. |
| Acabado (siete opciones) | **A** (siguiente) | Cambia el acabado en vivo, como vehículo o como robot. Bloqueado mientras las piezas se mueven. Las flechas recorren las opciones. |
| Colores (Carrocería, Detalles, Acento, Luces) | — | Abre el editor: selector de color y campo hexadecimal por zona (6 dígitos, mayúsculas o minúsculas, con o sin `#`; uno inválido no se aplica y muestra un error) y ocho paletas rápidas (Atardecer, Medianoche, Bosque, Polar, Lava, Pista, Arena y Ciber). Los cambios se ven en vivo, también durante la transformación. Al cambiar de acabado se vuelve a sus colores por defecto. |
| Transformar / Volver | barra espaciadora | Transforma en robot o vuelve a vehículo. |
| Hangar | **G** | Abre el hangar y vuelve al taller (ver [Hangar](#hangar)). |
| ＋ Guardar | — | Guarda la combinación actual en el hangar. Sin sesión abre «Entra en tu hangar». |
| Sonido | **M** | Sonido sintetizado con Web Audio (sin archivos de audio): servos y encaje al ritmo de la transformación, aterrizaje al volver y un aviso al cambiar de acabado. Desactivado al cargar; el `AudioContext` se crea al activarlo. |

Los atajos no actúan mientras el foco está en un campo de texto o en un selector de color, ni detrás de una ventana modal; en el hangar solo actúa la **G**. La telemetría muestra el estado (Vehículo, Transformando, Robot, Volviendo; anunciado a los lectores de pantalla), las transformaciones completas de la sesión y el acabado.

El contenedor de la escena expone para las pruebas `data-transform-state`, `data-vehicle`, `data-finish`, `data-colors` (los cuatro hexadecimales `#RRGGBB` separados por comas, en el orden de las zonas), `data-sound` (`on` u `off`), `data-view` (`workshop` o `hangar`), `data-garage` (`unavailable`, `loading`, `signed-out` o `signed-in`) y `data-garage-active` (id del vehículo del hangar cargado), y la variable CSS `--accent`.

Fuentes de la maqueta (Space Grotesk, Inter y JetBrains Mono) servidas por la propia aplicación desde los paquetes de Fontsource con `next/font/local`: ni el build ni la página dependen de red.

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

Los colores se cambian sobre los materiales existentes (`MaterialSet.setColors`), sin crearlos de nuevo.

## Vehículos

Cada vehículo es un rig como datos (`src/lib/rigs/`): piezas con primitivas, ranura de color, pose de vehículo, pose de robot y ventana temporal. Cada acabado añade su kit de piezas decorativas por vehículo (`kits.car`, `kits.bike`).

- **Coche** (`car.ts`): el de las referencias de diseño.
- **Moto** (`bike.ts`): deportiva carenada que se convierte en un robot corredor, más esbelto que el del coche. El motor pasa a pelvis, el depósito a pecho con la cúpula y el faro en el centro, la horquilla invertida a gemelos, el carenado inferior a muslos, la quilla a pies, el basculante y los escapes a brazos, los semimanillares a puños, la rueda trasera a escudo del brazo derecho y la rueda delantera a un aro detrás de la cabeza. La cabeza, escondida como cuadro de mandos detrás de la cúpula, sube, gira hacia delante y enciende los ojos en el tramo lento del ritmo épico, con el parabrisas (cuello alto) y el guardabarros (cresta). El cuerpo está montado en 0,66 de progreso.

Al cambiar de vehículo se liberan las geometrías y los materiales del rig anterior.

## Acabados

Siete acabados: low-poly plano, metálico pulido, cel-shading de cómic, neón sci-fi, juguete de plástico, mecha industrial e infernal. Cada uno define materiales, luces, entorno, efectos, piezas decorativas y curva de frenado (`src/lib/finishes/`).

- El selector «Acabado» y la tecla **A** cambian de acabado en vivo, como vehículo o como robot. Mientras las piezas se mueven, las opciones se desactivan y la tecla A no hace nada.
- `?finish=<id>` fija el acabado inicial (`low-poly-plano`, `metalico-pulido`, `comic`, `neon`, `juguete`, `industrial` o `infernal`). Un id desconocido cae en low-poly plano.
- En pantallas táctiles o muy pequeñas la calidad baja: resplandor a media resolución, la mitad de partículas, sombras de 1024 px y un contorno de tinta del cómic más fino (0,003 en lugar de 0,0045) que solo se dibuja en la malla principal de cada pieza, sin los detalles decorativos ni la peana.
- La transformación dura siempre lo mismo en tiempo real (unos 3,6 s de ida y 1,8 s de vuelta), aunque el dispositivo dibuje pocos fotogramas por segundo: si hace falta, salta fotogramas en lugar de estirarse. Para ello se desactiva el suavizado de retrasos de GSAP (`gsap.ticker.lagSmoothing(0)`).
- El contenedor de la escena expone `data-finish` (acabado activo), `data-finish-ready` (`true` cuando la GPU ha dibujado su primer fotograma) y `data-quality` (`high` o `low`).

## Hangar

Con sesión iniciada se guardan hasta 20 combinaciones (vehículo, acabado, colores y nombre) con su contador de transformaciones. Sin sesión se puede usar todo salvo guardar. Maqueta 05, vistas «Garaje» y «Login».

- **Cabecera**: Taller, Hangar (**G**) y Entrar o Salir. En móvil se pliegan en el menú ☰, junto al botón de sonido.
- **Entrar / Crear cuenta**: correo y contraseña (al crear cuenta, al menos 6 caracteres); el registro entra directamente, sin confirmación por correo. Errores en español (credenciales incorrectas, correo ya registrado, contraseña corta, red).
- **Guardar** («＋» del dock): pide un nombre de 1 a 40 caracteres (se recortan los espacios; se cuentan caracteres, no bytes). Con 20 vehículos muestra el error del límite.
- **Hangar**: contador «NN / 20» y 20 huecos numerados por orden de creación. Cada tarjeta muestra la miniatura, el nombre, «Vehículo · Acabado», los cuatro colores y «Transformado N veces». **Cargar** aplica el vehículo, el acabado y después los colores guardados, y vuelve al taller; **Borrar** pide confirmación.
- **Miniaturas**: son la silueta vectorial del vehículo pintada con sus cuatro colores sobre el fondo del acabado. No se capturan del lienzo ni se suben imágenes a Supabase: no cuestan almacenamiento, no dependen de la GPU y se ven igual en todos los dispositivos.
- **Contador**: al completar una transformación de un vehículo cargado del hangar (o recién guardado) se llama a `increment_transform` y se actualiza la tarjeta. Solo cuenta si el taller muestra exactamente esa combinación: si se cambia el acabado o un color, deja de contar.
- **Sin configuración de Supabase** (por ejemplo, en el CI) la aplicación compila y funciona igual; Entrar y Guardar muestran el aviso «Hangar no disponible».

### Supabase

- Solo variables públicas: `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (clave publicable). Nunca la clave secreta.
- Clientes con `@supabase/ssr` (`src/lib/supabase/`): el del navegador (sesión en cookies), el de servidor (`createServerSupabase`, para Server Components, Server Functions y Route Handlers; hoy la página no lo necesita porque es estática y todo el acceso a datos va del navegador a Supabase con RLS) y el `proxy` de Next 16 (`src/proxy.ts`), que refresca la sesión con `getClaims()` en cada navegación con cookie de sesión. En el servidor nunca se autoriza con `getSession()`.
- Migración `supabase/migrations/20261202083231_garage_vehicles.sql`: tabla `public.garage_vehicles` con RLS y cuatro políticas (`to authenticated`, `(select auth.uid()) = user_id`), permisos explícitos (nada para `anon`), trigger de 20 vehículos por usuario seguro frente a inserciones simultáneas (error `MS020` / `garage_limit_reached`) y RPC `increment_transform(vehicle_id)` con `security invoker`. Ninguna función `security definer`.
- **Riesgo aceptado**: la tabla concede `update` a `authenticated`, así que un usuario puede cambiar el contador de sus propios vehículos con una llamada directa a la API. Solo afecta a sus datos; RLS impide tocar los de otros.
- Prueba local de la migración con Docker: ver `supabase/tests/README.md`.

## Diagnóstico

Añade `?debug=1` a la URL para ver un deslizador del progreso de la transformación, los ejes de cada pieza (se pueden ocultar con la casilla «Ejes de las piezas», para revisar el diseño), los recursos de GPU vivos (geometrías, texturas y programas, para vigilar fugas al cambiar de acabado o de vehículo), el coste del último fotograma (llamadas de dibujo y triángulos) y el encuadre del rig (su caja proyectada en el lienzo, en fracciones de 0 a 1 desde arriba y desde la izquierda; las pruebas de móvil la usan para comprobar que el robot no queda cortado por arriba). Con `?debug=1&quality=low` o `&quality=high` se fuerza el nivel de calidad, para comparar el coste de los efectos. En este modo la cámara no gira sola, el robot no se balancea y el entorno no se anima (partículas, luces que laten, rejilla), de modo que las capturas solo dependen de las poses; al mover el deslizador la cámara pasa al encuadre de robot y se queda fija, de modo que todas las poses se ven desde el mismo punto; y el lienzo conserva su búfer de dibujo (`preserveDrawingBuffer`) para que las pruebas E2E puedan leer sus píxeles; fuera del diagnóstico no se conserva, para no pagar ese coste en móvil.

## Requisitos

- Node.js 24 (ver `.nvmrc`) y npm 11.

## Instalación

```bash
npm ci
cp .env.example .env.local   # variables públicas de Supabase (sin ellas no hay hangar)
npx playwright install chromium   # solo para las pruebas E2E
```

Desarrollo local: `npm run dev` y abre `http://localhost:3000`.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run typecheck` | Comprueba los tipos con `tsc --noEmit`. |
| `npm run lint` | ESLint sobre todo el proyecto, sin avisos permitidos (`--max-warnings=0`). |
| `npm test` | Pruebas unitarias con Vitest (una sola ejecución). |
| `npm run test:rls` | Prueba de RLS contra el proyecto real de Supabase con dos usuarios de prueba (Vitest, separada de `npm test`). Necesita `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `RLS_USER_A_EMAIL`, `RLS_USER_A_PASSWORD`, `RLS_USER_B_EMAIL` y `RLS_USER_B_PASSWORD` en el entorno; si falta alguna, se omite y lo avisa. Borra los datos que crea (prefijo `RLS `). |
| `npm run build` | Build de producción con `next build`. |
| `npm run e2e` | Pruebas E2E con Playwright en escritorio y móvil emulado (Chromium con WebGL por software). Si `BASE_URL` está definida, prueba esa URL; si no, construye y arranca el servidor de producción local en el puerto 3100. Los siete acabados y los colores por zona se prueban en escritorio (`acabados.spec.ts` y `*-escritorio.spec.ts`); tres acabados y la interfaz táctil, en móvil (`*-movil.spec.ts`); la transformación y la accesibilidad, en los dos. El hangar se prueba en los dos: sin sesión siempre (`hangar-sin-sesion.spec.ts`) y con sesión (`hangar.spec.ts`) solo con las variables públicas de Supabase y `E2E_USER_EMAIL` y `E2E_USER_PASSWORD`; si faltan, se omiten con un mensaje. Las pruebas con sesión borran lo que crean (prefijo `E2E `). Las variables se leen del entorno del proceso: el build las incluye si están definidas al construir. En local, si ya hay un servidor en el puerto 3100 se reutiliza tal cual, así que debe estar construido con las mismas variables que la prueba. En el CI la suite se reparte en fragmentos (`--shard`) que se ejecutan en paralelo (ver «Pruebas E2E: resolución y tiempos»). |

## Pruebas E2E: resolución y tiempos

Con WebGL por software (SwiftShader) el coste de cada fotograma crece con los píxeles del lienzo. Para que la suite tarde menos, las pruebas emulan un navegador con menor densidad de píxeles (`deviceScaleFactor` en `playwright.config.ts`); la aplicación no cambia ni sabe que la prueban: lee `window.devicePixelRatio` como en cualquier navegador y renderiza su lienzo con esa densidad. La ventana en píxeles CSS es la de siempre, así que la maquetación, el encuadre y el nivel de calidad de los efectos no cambian.

| Proyecto | Ventana (px CSS) | Densidad | Lienzo (px) | Pruebas |
|---|---|---|---|---|
| `escritorio` | 1280 × 720 | 0,5 | 640 × 360 | Todas las de escritorio salvo las de tamaño real |
| `escritorio-real` | 1280 × 720 | 1 | 1280 × 720 | Las de la etiqueta `@tamano-real` (lista en `playwright.config.ts`) |
| `movil` (Pixel 7) | 412 × 839 | 0,75 | 309 × 629 | Todas las de móvil |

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

Ningún umbral cambia. El encuadre (`MIN_TOP_MARGIN`) se mide con la caja del rig proyectada, no con píxeles, y da los mismos valores a cualquier resolución.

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

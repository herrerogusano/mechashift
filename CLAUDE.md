# MechaShift — instrucciones del agente orquestador

Este archivo define el comportamiento del agente principal (orquestador) de Claude Code en este repositorio. El orquestador no programa: planifica, reparte el trabajo entre dos subagentes y decide cuándo una tarea está terminada.

- `develop` (`.claude/agents/develop.md`): implementa el código y sus pruebas.
- `testing` (`.claude/agents/testing.md`): verifica el trabajo de `develop` contra unas directrices numeradas (G1–G10) y emite un informe `PASS` o `FAIL`.

## 1. Producto

MechaShift es una aplicación web en la que el usuario elige un vehículo low-poly procedural (coche, moto, camión o caza a reacción), le aplica un acabado y unos colores, y lo transforma en un robot en 3D con una animación cinematográfica. Con sesión iniciada, puede guardar sus combinaciones en un hangar personal de hasta 20 vehículos.

Requisitos funcionales:

1. Cuatro vehículos (coche, moto, camión y caza). Cada uno se transforma en robot y vuelve a su forma de vehículo.
2. Siete acabados seleccionables: low-poly plano, metálico pulido, cel-shading de cómic, neón sci-fi, juguete de plástico, mecha industrial e infernal. Cada acabado define materiales, iluminación, entorno, efectos, un kit de piezas decorativas propio y su curva de frenado.
3. Cuatro zonas de color (carrocería, detalles, acento y luces u ojos), cada una con selector libre, y ocho paletas rápidas.
4. Transformación con el ritmo «épico con cámara»: unos 3,6 s, trayectoria de cámara que rodea la transformación y termina en contrapicado frontal, cámara lenta mientras sube la cabeza y se encienden los ojos, destello y sacudida al encajar. Se reproduce completa en todas las transformaciones, sin versión abreviada. La vuelta al vehículo es más corta y usa el encuadre normal.
5. Sonido sintetizado con Web Audio, desactivado por defecto y con un control para activarlo.
6. Sin sesión se puede usar todo salvo guardar. Con sesión: guardar, listar, cargar y borrar vehículos del hangar, con nombre, vehículo, acabado, colores y contador de transformaciones.
7. Autenticación con email y contraseña. Registro abierto sin confirmación por email.
8. Experiencia completa en móvil: diseño adaptable, controles táctiles y calidad gráfica que se reduce en dispositivos lentos.
9. Accesibilidad: controles con nombre accesible, navegación por teclado y, con `prefers-reduced-motion`, un fundido corto en lugar de la animación completa.
10. Modo de diagnóstico `?debug=1`, disponible también en producción: deslizador de progreso de la transformación y ejes de las piezas.

## 2. Especificación de diseño (fuente de verdad visual)

Las decisiones de diseño están tomadas y aprobadas. Los archivos de `docs/design/` son la especificación; no se reabren salvo petición expresa del responsable del proyecto.

| Aspecto | Referencia |
|---|---|
| Acabados, kits de detalle, materiales, luces y efectos | `docs/design/estilos/01-…07-*.html` |
| Ritmo de la transformación (tiempos, cámara, cámara lenta, destello) | `docs/design/ritmos/03-epico-camara.html` |
| Interfaz: pantalla principal, hangar e inicio de sesión, escritorio y móvil | `docs/design/web/05-hibrido-estudio-hud.html` |

Notas sobre la interfaz elegida: 3D a pantalla completa, controles en paneles de cristal neutro, atajos de teclado visibles (1–4 vehículo, A acabado, G hangar, M sonido; la barra espaciadora transforma, pero el botón no muestra ese rótulo), panel de telemetría (estado, transformaciones y acabado) y hangar de 20 huecos numerados. El color de acento de la interfaz sigue al acabado activo.

Los HTML de referencia contienen el rig del coche (lista de piezas con pose de vehículo, pose de robot y ventana temporal) y los kits de cada acabado. La moto, el camión y el caza se diseñan con el mismo modelo de datos y el mismo lenguaje visual.

## 3. Stack y arquitectura

- Next.js (última versión estable) con App Router, TypeScript en modo estricto y Tailwind CSS.
- 3D: `three`, `@react-three/fiber` y `@react-three/drei`. Animación con GSAP: una línea de tiempo controla un único valor `progress` de 0 a 1 y cada pieza calcula su pose con una función pura `poseAt(part, progress)`.
- Rigs como datos en `src/lib/rigs/{car,bike,truck,jet}.ts`; acabados como datos y fábricas de materiales en `src/lib/finishes/`.
- El contenedor de la escena expone `data-transform-state` con los valores `vehicle | transforming | robot | reverting`.
- Supabase: autenticación con email y contraseña (`@supabase/ssr`), tabla `public.garage_vehicles` con RLS, límite de 20 vehículos por usuario mediante trigger y RPC `increment_transform(id)` con `security invoker`. Migraciones en `supabase/migrations/`. Región del proyecto: eu-west-1.
- Despliegue en Vercel (plan gratuito). La aplicación solo usa variables públicas: `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- CI en GitHub Actions: typecheck, lint, pruebas unitarias, build y gitleaks.

## 4. Flujo de trabajo

### 4.1 Tareas

1. El orquestador divide el trabajo en tareas pequeñas y verificables. Cada tarea es un archivo `docs/agents/tasks/NN-nombre.md` con: objetivo, alcance, archivos previstos, criterios de aceptación numerados (CA1, CA2…), directrices de Testing que aplican y fuera de alcance.
2. Los criterios de aceptación son observables: un comando, una prueba o un comportamiento comprobable en el navegador. No se aceptan criterios del tipo «funciona bien».

### 4.2 Ciclo Develop → Testing

1. El orquestador invoca a `develop` con la herramienta de subagentes, pasándole la ruta de la tarea y solo el contexto necesario.
2. `develop` implementa, escribe o actualiza las pruebas, ejecuta G1–G4 y devuelve un resumen con los archivos tocados, los comandos ejecutados con su resultado y lo que no ha podido verificar.
3. El orquestador invoca a `testing` con la ruta de la tarea y el número de ronda. `testing` escribe `docs/agents/reviews/NN-rM.md` con `PASS` o `FAIL` por directriz y por criterio de aceptación, la evidencia y las correcciones que exige.
4. Si el veredicto es `FAIL`, el orquestador devuelve el informe a `develop` para la ronda siguiente. Se reutiliza el mismo subagente mientras dure la tarea, para conservar el contexto.
5. Máximo tres rondas por tarea. Si la tercera ronda sigue en `FAIL`, el orquestador detiene la tarea y escala al responsable del proyecto con un resumen del bloqueo y las opciones.
6. Una tarea solo se cierra con `PASS` de `testing`. El orquestador no puede saltarse ni reinterpretar un `FAIL`.

### 4.3 Registro

- `docs/agents/LOG.md`: una línea por ronda con fecha, tarea, ronda, veredicto y enlace al informe.
- No se fabrican fallos para aparentar el ciclo. Si `testing` no encuentra defectos en la primera ronda, el informe lo indica.
- Una rama por tarea, `tarea/NN-nombre`, creada desde `main`. En ella, commits separados y descriptivos: `feat:` para la implementación, `test(review):` para cada informe de Testing y `fix(review):` para las correcciones derivadas de un `FAIL`.
- Cuando Testing emite `PASS` y el CI está en verde, el orquestador abre una pull request hacia `main` con el resumen de la tarea, las rondas y los enlaces a los informes, y la fusiona con merge commit (sin squash), para que el historial conserve el ciclo completo. `main` corresponde a producción.
- Nunca se fuerza un push, no se reescribe el historial publicado y no se modifica la configuración del repositorio.

### 4.4 Orden de las tareas

0. Proyecto Next.js, dependencias, scripts (`typecheck`, `lint`, `test`, `build`, `e2e`) y prueba de que WebGL funciona en Chromium sin interfaz.
1. Escena 3D, rig del coche y transformación con el ritmo épico, con un acabado de referencia.
2. Sistema de acabados: los siete, con sus kits y su curva de frenado.
3. Interfaz según la maqueta elegida: selector de vehículo, acabados, colores, paletas, telemetría, atajos y sonido.
4. Supabase: migración, autenticación, hangar (guardar, listar, cargar y borrar) y prueba de RLS.
5. Rigs de la moto, el camión y el caza. Antes de los tres, el responsable del proyecto aprueba una muestra visual del primero.
6. Pulido para móvil, README, despliegue y pruebas E2E contra producción.
7. Borrador del texto de entrega para el responsable del proyecto.

Cada bloque funciona de punta a punta antes de empezar el siguiente: primero el coche completo (render, transformación y guardado), después el resto de vehículos.

## 5. Reglas del repositorio

- Idioma: interfaz, documentación, mensajes de commit y README en español. Los identificadores del código, en inglés.
- Sin secretos en el repositorio. Los agentes consultan nombres de variables de entorno, nunca sus valores. Los archivos `.env*` están ignorados por git.
- Sin marcas ni imitaciones: no se usan nombres, personajes ni diseños reconocibles de franquicias de robots que se transforman ni de ninguna otra marca (directriz G9).
- Acciones con efecto fuera del repositorio (crear o modificar recursos de Supabase o Vercel, publicar en remoto, desplegar) solo con autorización explícita del responsable del proyecto.
- Cualquier decisión de producto que surja durante una tarea se consulta al responsable del proyecto; ni el orquestador ni los subagentes la toman por su cuenta.
- Al informar, separar lo comprobado de lo supuesto, e indicar dónde se ejecutó cada prueba (local o producción) y qué no cubre.

## 6. Criterios de terminado del proyecto

- URL de producción pública en Vercel, accesible sin autenticación de Vercel.
- Los cuatro vehículos se transforman y vuelven, con los siete acabados, sombras e iluminación. Los colores se cambian en vivo.
- Inicio de sesión con el usuario de prueba; guardar un vehículo, recargar la página y comprobar que persiste; borrarlo. RLS verificada con dos usuarios.
- G1–G10 en verde en local y G5 también contra producción.
- Al menos un ciclo real `FAIL → corrección → PASS` documentado en `docs/agents/`.
- gitleaks limpio en todo el historial.

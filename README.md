# MechaShift

Aplicación web en la que eliges un vehículo low-poly (coche, moto, camión o caza), le aplicas un acabado y unos colores y lo transformas en un robot en 3D con una animación cinematográfica. Con sesión iniciada puedes guardar tus combinaciones en un hangar personal.

> Versión en desarrollo: de momento la página principal muestra el coche y su transformación en robot (botón «Transformar» o barra espaciadora) con siete acabados a elegir. El README completo llegará con el despliegue.

## Acabados

Siete acabados: low-poly plano, metálico pulido, cel-shading de cómic, neón sci-fi, juguete de plástico, mecha industrial e infernal. Cada uno define materiales, luces, entorno, efectos, piezas decorativas y curva de frenado (`src/lib/finishes/`).

- El selector «Acabado» (provisional hasta la interfaz definitiva) y la tecla **A** cambian de acabado en vivo, como vehículo o como robot. Mientras las piezas se mueven, el selector se bloquea y la tecla A no hace nada.
- `?finish=<id>` fija el acabado inicial (`low-poly-plano`, `metalico-pulido`, `comic`, `neon`, `juguete`, `industrial` o `infernal`). Un id desconocido cae en low-poly plano.
- En pantallas táctiles o muy pequeñas la calidad baja: resplandor a media resolución, la mitad de partículas, sombras de 1024 px y un contorno de tinta del cómic más fino (0,003 en lugar de 0,0045) que solo se dibuja en la malla principal de cada pieza, sin los detalles decorativos ni la peana.
- La transformación dura siempre lo mismo en tiempo real (unos 3,6 s de ida y 1,8 s de vuelta), aunque el dispositivo dibuje pocos fotogramas por segundo: si hace falta, salta fotogramas en lugar de estirarse. Para ello se desactiva el suavizado de retrasos de GSAP (`gsap.ticker.lagSmoothing(0)`).
- El contenedor de la escena expone `data-finish` (acabado activo), `data-finish-ready` (`true` cuando la GPU ha dibujado su primer fotograma) y `data-quality` (`high` o `low`).

## Diagnóstico

Añade `?debug=1` a la URL para ver un deslizador del progreso de la transformación, los ejes de cada pieza, los recursos de GPU vivos (geometrías, texturas y programas, para vigilar fugas al cambiar de acabado) y el coste del último fotograma (llamadas de dibujo y triángulos). Con `?debug=1&quality=low` o `&quality=high` se fuerza el nivel de calidad, para comparar el coste de los efectos. En este modo la cámara no gira sola, el robot no se balancea y el entorno no se anima (partículas, luces que laten, rejilla), de modo que las capturas solo dependen de las poses; al mover el deslizador la cámara pasa al encuadre de robot y se queda fija, de modo que todas las poses se ven desde el mismo punto; y el lienzo conserva su búfer de dibujo (`preserveDrawingBuffer`) para que las pruebas E2E puedan leer sus píxeles; fuera del diagnóstico no se conserva, para no pagar ese coste en móvil.

## Requisitos

- Node.js 24 (ver `.nvmrc`) y npm 11.

## Instalación

```bash
npm ci
cp .env.example .env.local   # variables públicas de Supabase; aún no se usan
npx playwright install chromium   # solo para las pruebas E2E
```

Desarrollo local: `npm run dev` y abre `http://localhost:3000`.

## Scripts

| Script | Qué hace |
|---|---|
| `npm run typecheck` | Comprueba los tipos con `tsc --noEmit`. |
| `npm run lint` | ESLint sobre todo el proyecto, sin avisos permitidos (`--max-warnings=0`). |
| `npm test` | Pruebas unitarias con Vitest (una sola ejecución). |
| `npm run build` | Build de producción con `next build`. |
| `npm run e2e` | Pruebas E2E con Playwright en escritorio y móvil emulado (Chromium con WebGL por software). Si `BASE_URL` está definida, prueba esa URL; si no, construye y arranca el servidor de producción local en el puerto 3100. Los siete acabados se prueban en escritorio y tres de ellos en móvil. En el CI la suite se reparte en seis fragmentos (`--shard`) que se ejecutan en paralelo. |

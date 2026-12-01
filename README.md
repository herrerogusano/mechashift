# MechaShift

Aplicación web en la que eliges un vehículo low-poly (coche, moto, camión o caza), le aplicas un acabado y unos colores y lo transformas en un robot en 3D con una animación cinematográfica. Con sesión iniciada puedes guardar tus combinaciones en un hangar personal.

> Versión en desarrollo: de momento la página principal muestra el coche con el acabado low-poly plano y su transformación en robot (botón «Transformar» o barra espaciadora). El README completo llegará con el despliegue.

## Diagnóstico

Añade `?debug=1` a la URL para ver un deslizador del progreso de la transformación y los ejes de cada pieza. En este modo la cámara no gira sola ni el robot se balancea; al mover el deslizador la cámara pasa al encuadre de robot y se queda fija, de modo que todas las poses se ven desde el mismo punto; y el lienzo conserva su búfer de dibujo (`preserveDrawingBuffer`) para que las pruebas E2E puedan leer sus píxeles; fuera del diagnóstico no se conserva, para no pagar ese coste en móvil.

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
| `npm run e2e` | Pruebas E2E con Playwright en escritorio y móvil emulado (Chromium con WebGL por software). Si `BASE_URL` está definida, prueba esa URL; si no, construye y arranca el servidor de producción local en el puerto 3100. |

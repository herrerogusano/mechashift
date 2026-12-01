# MechaShift

Aplicación web en la que eliges un vehículo low-poly (coche, moto, camión o caza), le aplicas un acabado y unos colores y lo transformas en un robot en 3D con una animación cinematográfica. Con sesión iniciada puedes guardar tus combinaciones en un hangar personal.

> Versión inicial: de momento la página principal muestra una escena 3D de prueba (sonda WebGL). El README completo llegará con el despliegue.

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

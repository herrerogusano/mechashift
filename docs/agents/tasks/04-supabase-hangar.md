# Tarea 04 · Supabase: autenticación y hangar

Rama: `tarea/04-supabase-hangar` (desde `main`, con la tarea 03 fusionada).

## Objetivo

Con sesión iniciada, el usuario guarda en su hangar personal (hasta 20 vehículos) la combinación de vehículo, acabado y colores, con nombre y contador de transformaciones; la lista, la carga y la borra. Sin sesión se puede usar todo salvo guardar. La seguridad se apoya en RLS, verificada con dos usuarios reales.

## Especificación de referencia

- Hangar e inicio de sesión, escritorio y móvil: `docs/design/web/05-hibrido-estudio-hud.html` (vistas «Garaje» y «Login»): cabecera con Taller / Hangar (atajo **G**) / Entrar o Salir, hangar con contador «NN / 20», tarjetas con miniatura, nombre, «Vehículo · Acabado», los cuatro puntos de color, «Transformado N veces», botones Cargar y Borrar, huecos libres numerados hasta 20; ventana «Entra en tu hangar» con pestañas Entrar / Crear cuenta, correo, contraseña y el texto «Sin cuenta puedes jugar con todo…». Botón «＋ Guardar» en la pantalla principal.
- Proyecto de Supabase ya creado (eu-west-1). Lo configura el orquestador: Develop no tiene credenciales de gestión y no aplica la migración en remoto.

## Alcance

1. **Migración** en `supabase/migrations/<timestamp>_garage_vehicles.sql` (nombre con el formato de la CLI de Supabase):
   - Tabla `public.garage_vehicles`: `id uuid` primaria por defecto `gen_random_uuid()`, `user_id uuid not null default auth.uid()` con referencia a `auth.users(id) on delete cascade`, `name text` (1–40 caracteres tras recortar espacios), `vehicle text` (`car | bike | truck | jet`), `finish text` (los siete ids), cuatro colores (`color_body`, `color_detail`, `color_accent`, `color_lights`) con `check` de hexadecimal de 6 dígitos, `transform_count integer not null default 0 check (>= 0)`, `created_at` y `updated_at` (`timestamptz`, `updated_at` mantenido por trigger). Índice por `user_id`.
   - RLS activada y **exactamente cuatro políticas** (select, insert, update, delete) `to authenticated` con la condición `(select auth.uid()) = user_id` (forma recomendada por Supabase de `auth.uid() = user_id`; G7 la acepta). La de update lleva `using` y `with check`.
   - Permisos explícitos: `revoke all` a `anon` y `grant select, insert, update, delete` a `authenticated` (el proyecto puede no exponer las tablas nuevas a la Data API por defecto).
   - Trigger `before insert` que impide más de 20 vehículos por usuario, seguro frente a inserciones concurrentes (por ejemplo, `pg_advisory_xact_lock` por usuario), con un error con código y mensaje identificables por el cliente.
   - RPC `public.increment_transform(vehicle_id uuid)` con `security invoker`, `set search_path = ''`, que incrementa en 1 el contador del vehículo propio y devuelve el nuevo valor; `revoke execute` a `anon` y `public`, `grant execute` a `authenticated`.
   - Ninguna función `security definer`.
2. **Clientes de Supabase** con `@supabase/ssr` y la **clave publicable** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`): cliente de navegador y de servidor, y refresco de sesión con el mecanismo vigente de Next 16 (`proxy`). Consultar la documentación actual de Supabase para Next.js antes de escribirlo (`getClaims`/`getUser` en el servidor, nunca confiar en `getSession` para autorizar).
3. **Sin variables de Supabase** (por ejemplo, en el CI): la aplicación compila y funciona sin sesión; Entrar y Guardar muestran un aviso accesible de que el hangar no está disponible. Sin errores de consola.
4. **Autenticación** con email y contraseña: registro abierto e inicio de sesión inmediato tras registrarse (sin confirmación por email), cierre de sesión, mensajes de error en español (credenciales incorrectas, email ya registrado, contraseña corta).
5. **Hangar** (vista «Hangar», atajo **G**, también desde la cabecera): lista ordenada por fecha, contador «NN / 20», 20 huecos numerados, tarjetas como en la maqueta (la miniatura puede ser una captura del lienzo reducida guardada en el cliente o un icono del vehículo con los colores; documentar la elección y no subir imágenes a Supabase). Cargar aplica vehículo, acabado y colores y vuelve al taller; Borrar pide confirmación accesible.
6. **Guardar**: diálogo con nombre (1–40), guarda la combinación actual; con 20 vehículos muestra el error del límite. Sin sesión, Guardar abre el inicio de sesión.
7. **Contador**: al completar una transformación de un vehículo cargado desde el hangar (o recién guardado), se llama a `increment_transform` y se actualiza la tarjeta.
8. **Validación en el cliente** del esquema del hangar (nombre, vehículo, acabado, colores) con la misma regla que la migración, en `src/lib/garage/` y con pruebas unitarias (G4).
9. **Prueba de RLS** `npm run test:rls` (Vitest, archivo separado de `npm test`) contra el proyecto real, que se activa solo si existen `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y las credenciales de dos usuarios de prueba (`RLS_USER_A_EMAIL`, `RLS_USER_A_PASSWORD`, `RLS_USER_B_EMAIL`, `RLS_USER_B_PASSWORD`); si faltan, se omite con un mensaje claro (no pasa en falso). Comprueba con clientes reales iniciando sesión: A crea un vehículo; B no lo ve en select, no puede actualizarlo, borrarlo ni incrementar su contador (0 filas o error), no puede insertar con `user_id` de A; `anon` no lee nada; el límite de 20 se aplica (insertar 21 falla) y los datos creados se limpian al final.
10. **E2E del hangar** (`tests/e2e/hangar.spec.ts`) que se activan con las mismas variables y un usuario de prueba (`E2E_USER_EMAIL`, `E2E_USER_PASSWORD`): iniciar sesión, guardar un vehículo con nombre con acentos, recargar la página y verlo, cargarlo y comprobar `data-vehicle`, `data-finish` y `data-colors`, transformar y ver el contador incrementado, borrarlo. Sin variables, se omiten con mensaje. Las E2E que no necesitan sesión (aviso sin Supabase, apertura del diálogo, axe del hangar vacío y del inicio de sesión) se ejecutan siempre.
11. Las variables se leen del entorno del proceso; **ningún archivo de credenciales en el repo**. `.env.example` lista los nombres nuevos con valores vacíos.

## Criterios de aceptación

- **CA1** — G1, G2 y G3 en verde (también sin variables de Supabase).
- **CA2** — Pruebas unitarias del esquema del hangar (G4): nombre de 1 a 40 caracteres (con acentos, espacios recortados, 41 caracteres inválido, vacío inválido), vehículo y acabado dentro de los permitidos, cuatro colores hexadecimales válidos en mayúsculas y minúsculas e inválidos.
- **CA3** — La migración cumple G7 al pie de la letra (RLS, cuatro políticas con la condición indicada, trigger de 20, RPC `security invoker`), y no contiene `security definer` ni concesiones a `anon`.
- **CA4** — `npm run test:rls` en verde contra el proyecto real con dos usuarios (lo ejecuta el orquestador o Testing con las variables en el entorno), y falla en una mutación (por ejemplo, una política de select sin condición aplicada en un esquema temporal o simulada en una copia de la migración revisada a mano; Testing documenta cómo lo comprueba).
- **CA5** — E2E del hangar en verde contra el proyecto real en local, en escritorio y móvil: guardar, recargar y persistir, cargar, contador, borrar.
- **CA6** — E2E sin variables: la app funciona, Entrar/Guardar muestran el aviso, sin errores de consola.
- **CA7** — axe sin violaciones `serious` ni `critical` en el hangar (vacío y con vehículos) y en el inicio de sesión, escritorio y móvil; navegación por teclado del diálogo con foco atrapado y retorno del foco.
- **CA8** — G6: sin `sb_secret_`, `service_role` ni JWT en el repo ni en `.next/static`; la clave publicable no se escribe en el repo.
- **CA9** — Comparación visual del hangar y del inicio de sesión con la maqueta 05 (capturas fuera del repo y nota de Testing).
- **CA10** — CI de la rama en verde (sin variables de Supabase: las pruebas con sesión se omiten con mensaje y las demás pasan).

## Directrices de Testing que aplican

G1–G10. G7 completa. G5 del hangar contra el proyecto real en local; contra producción, en la tarea 06.

## Notas de las tareas anteriores

- En móvil, el botón de sonido ocupa el sitio del menú de la cabecera (tarea 03): la navegación Taller / Hangar / Entrar en móvil debe encajar sin perder el control de sonido (por ejemplo, el menú ☰ de la maqueta con el sonido dentro o al lado).
- Al cambiar de acabado se vuelve a los colores por defecto del acabado (decisión provisional pendiente del responsable). Cargar un vehículo del hangar debe aplicar acabado y **después** colores, de modo que los colores guardados prevalezcan.
- Los fragmentos E2E 2/6 y 3/6 del CI rondan 9 min de 20: las pruebas nuevas de esta tarea no deben ir a esos fragmentos; reequilibrar si hace falta.

## Fuera de alcance

Rigs de moto, camión y caza (tarea 05); despliegue (tarea 06); recuperación de contraseña y confirmación por email (descartadas).

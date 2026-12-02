# Prueba local de la migración del hangar

Banco de pruebas SQL de `supabase/migrations/*_garage_vehicles.sql` en un Postgres 17 desechable con Docker. No se conecta a ningún proyecto de Supabase y no forma parte del CI.

```bash
# Desde la raíz del repositorio, con Docker en marcha (Linux, macOS, WSL o Git Bash en Windows)
bash supabase/tests/run.sh
# Otra versión de la migración (por ejemplo, una copia modificada para comprobar que la prueba falla)
bash supabase/tests/run.sh /ruta/a/copia.sql
```

Termina con código 0 y `CONCURRENCIA OK` si todo pasa; con código distinto de 0 y `FALLO [...]` o `CONCURRENCIA FALLO` si no.

| Archivo | Qué hace |
|---|---|
| `00_supabase_stub.sql` | Simula lo mínimo de Supabase: roles `anon` y `authenticated`, `auth.users`, `auth.uid()` (lee `request.jwt.claims`, como Supabase) y los privilegios por defecto de un proyecto existente (todo concedido a los dos roles), para comprobar que la migración los revoca. |
| `garage_vehicles_test.sql` | Comprobaciones: RLS activada; exactamente cuatro políticas `to authenticated` con `(select auth.uid()) = user_id`; ninguna función `security definer` y `search_path` vacío; `anon` sin privilegios; `anon` no lee, no inserta ni ejecuta la RPC; un usuario no ve, modifica, borra ni cuenta los vehículos de otro, ni inserta en su nombre; reglas de nombre, vehículo, acabado, colores y contador; `updated_at`; límite de 20 (también con una inserción múltiple) con el error `MS020`; borrado en cascada al borrar el usuario. |
| `run.sh` | Levanta el contenedor, aplica la simulación, la migración (en una transacción) y las comprobaciones, y lanza dos inserciones simultáneas con 19 vehículos para comprobar que el bloqueo del trigger deja exactamente 20. |

Limitaciones: `auth.uid()` y los roles son una simulación; no pasa por PostgREST ni por la autenticación real. Eso lo cubre `npm run test:rls` contra el proyecto.

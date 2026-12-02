#!/usr/bin/env bash
# Prueba local de la migración del hangar en un Postgres 17 con Docker.
#
# Uso (desde la raíz del repositorio, con Docker en marcha):
#   bash supabase/tests/run.sh [migración.sql]
#
# Sin argumento usa la migración `*_garage_vehicles.sql` de `supabase/migrations/`.
# Levanta un contenedor desechable, simula lo mínimo de Supabase
# (`00_supabase_stub.sql`), aplica la migración en una transacción, ejecuta las
# comprobaciones (`garage_vehicles_test.sql`) y una carrera de dos inserciones
# simultáneas contra el límite de 20. Borra el contenedor al terminar.
# No se conecta a ningún proyecto de Supabase.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
MIGRATION="${1:-$(ls "$HERE"/../migrations/*_garage_vehicles.sql | head -n 1)}"
NAME="mechashift-pgtest-$$"
WORK="$(mktemp -d)"
export MSYS_NO_PATHCONV=1

# En Git Bash (Windows), `docker cp` necesita rutas de Windows.
host_path() {
  if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi
}

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test postgres:17 >/dev/null
for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U postgres -q && break; sleep 1; done
sleep 2

docker cp "$(host_path "$HERE/00_supabase_stub.sql")" "$NAME:/00_stub.sql"
docker cp "$(host_path "$MIGRATION")" "$NAME:/10_migration.sql"
docker cp "$(host_path "$HERE/garage_vehicles_test.sql")" "$NAME:/20_tests.sql"

PSQL=(docker exec -i "$NAME" psql -U postgres -X -q -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f /00_stub.sql
echo "== migración: $(basename "$MIGRATION")"
"${PSQL[@]}" -1 -f /10_migration.sql
echo "== comprobaciones"
STATUS=0
"${PSQL[@]}" -f /20_tests.sql >"$WORK/tests.txt" 2>&1 || STATUS=$?
grep -E "NOTICE:  ok|FALLO|ERROR|TODAS" "$WORK/tests.txt" || true
if [ "$STATUS" -ne 0 ]; then echo "COMPROBACIONES FALLIDAS"; exit 1; fi

echo "== concurrencia: dos inserciones simultáneas con 19 vehículos"
C="'cccccccc-cccc-cccc-cccc-cccccccccccc'"
"${PSQL[@]}" -c "insert into public.garage_vehicles (user_id, name, vehicle, finish, color_body, color_detail, color_accent, color_lights) select $C, 'C ' || g, 'car', 'neon', '#000000', '#000000', '#000000', '#000000' from generate_series(1, 19) g;"
TX="set role authenticated; select t.as_user($C); insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('Carrera', 'car', 'neon', '#000000', '#000000', '#000000', '#000000'); select pg_sleep(2);"
( docker exec -i "$NAME" psql -U postgres -X -q -c "begin; $TX commit;" >"$WORK/s1.txt" 2>&1 || true ) &
sleep 0.7
( docker exec -i "$NAME" psql -U postgres -X -q -c "begin; $TX commit;" >"$WORK/s2.txt" 2>&1 || true ) &
wait
grep -h -E "ERROR" "$WORK/s1.txt" "$WORK/s2.txt" || true
COUNT=$("${PSQL[@]}" -At -c "select count(*) from public.garage_vehicles where user_id = $C;")
echo "vehículos tras la carrera: $COUNT (se esperan 20)"
[ "$COUNT" = "20" ] && echo "CONCURRENCIA OK" || { echo "CONCURRENCIA FALLO"; exit 1; }

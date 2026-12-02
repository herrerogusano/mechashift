-- Comprobaciones de la migración del hangar (RLS, permisos, checks, límite de 20, cascada).
-- Se ejecutan con `bash supabase/tests/run.sh` (ver README.md); fallan con «FALLO [...]».
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set B '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''

-- ---------------------------------------------------------------- catálogo
select t.expect('RLS activada', relrowsecurity) from pg_class where oid = 'public.garage_vehicles'::regclass;
select t.expect('exactamente 4 políticas', count(*) = 4) from pg_policies where schemaname = 'public' and tablename = 'garage_vehicles';
select t.expect('una política por operación', array_agg(cmd order by cmd) = array['DELETE','INSERT','SELECT','UPDATE']) from pg_policies where tablename = 'garage_vehicles';
select t.expect('políticas solo para authenticated', bool_and(roles = '{authenticated}')) from pg_policies where tablename = 'garage_vehicles';
select t.expect('políticas permisivas', bool_and(permissive = 'PERMISSIVE')) from pg_policies where tablename = 'garage_vehicles';
select policyname, cmd, qual, with_check from pg_policies where tablename = 'garage_vehicles' order by cmd;
select t.expect('ninguna función security definer', not bool_or(prosecdef)) from pg_proc where pronamespace = 'public'::regnamespace;
select t.expect('search_path vacío en todas', bool_and(proconfig @> array['search_path=""'])) from pg_proc where pronamespace = 'public'::regnamespace;
select proname, prosecdef, proconfig, proacl from pg_proc where pronamespace = 'public'::regnamespace order by proname;
select t.expect('anon sin privilegios de tabla', not (has_table_privilege('anon', 'public.garage_vehicles', 'select') or has_table_privilege('anon', 'public.garage_vehicles', 'insert') or has_table_privilege('anon', 'public.garage_vehicles', 'update') or has_table_privilege('anon', 'public.garage_vehicles', 'delete') or has_table_privilege('anon', 'public.garage_vehicles', 'truncate') or has_table_privilege('anon', 'public.garage_vehicles', 'references') or has_table_privilege('anon', 'public.garage_vehicles', 'trigger')));
select t.expect('authenticated: solo CRUD', has_table_privilege('authenticated', 'public.garage_vehicles', 'select,insert,update,delete') and not has_table_privilege('authenticated', 'public.garage_vehicles', 'truncate') and not has_table_privilege('authenticated', 'public.garage_vehicles', 'trigger') and not has_table_privilege('authenticated', 'public.garage_vehicles', 'references'));
select t.expect('anon no ejecuta la RPC', not has_function_privilege('anon', 'public.increment_transform(uuid)', 'execute'));
select t.expect('authenticated ejecuta la RPC', has_function_privilege('authenticated', 'public.increment_transform(uuid)', 'execute'));
select t.expect('nadie del cliente ejecuta las funciones de trigger', not (has_function_privilege('anon', 'public.garage_vehicles_enforce_limit()', 'execute') or has_function_privilege('authenticated', 'public.garage_vehicles_enforce_limit()', 'execute') or has_function_privilege('anon', 'public.garage_vehicles_set_updated_at()', 'execute') or has_function_privilege('authenticated', 'public.garage_vehicles_set_updated_at()', 'execute')));
select t.expect('índice por user_id', exists (select 1 from pg_indexes where tablename = 'garage_vehicles' and indexdef like '%(user_id)%'));
\dp public.garage_vehicles

-- ---------------------------------------------------------------- anon
set role anon;
select t.expect_error('anon select', 'select * from public.garage_vehicles', '42501');
select t.expect_error('anon insert', $$insert into public.garage_vehicles (user_id, name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '42501');
select t.expect_error('anon rpc', $$select public.increment_transform('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')$$, '42501');
reset role;

-- ---------------------------------------------------------------- usuario A crea
set role authenticated;
select t.as_user(:A);
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
values ('Furgón Ñandú ágil', 'car', 'metalico-pulido', '#E4573D', '#1f2a44', '#FFD166', '#7cf7ff');
select t.expect('A ve su vehículo con user_id por defecto', count(*) = 1 and bool_and(user_id = :A::uuid)) from public.garage_vehicles;
select t.expect('contador inicial 0', transform_count = 0) from public.garage_vehicles;
select t.expect('RPC A -> 1', public.increment_transform((select id from public.garage_vehicles limit 1)) = 1);
select t.expect('RPC A -> 2', public.increment_transform((select id from public.garage_vehicles limit 1)) = 2);
select t.expect('RPC id inexistente -> null', public.increment_transform(gen_random_uuid()) is null);
select t.expect_error('A no puede ceder su vehículo a B', $$update public.garage_vehicles set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'$$, '42501');
reset role;
create temp table a_vehicle as select id, updated_at from public.garage_vehicles;
grant select on a_vehicle to authenticated;

-- ---------------------------------------------------------------- usuario B
set role authenticated;
select t.as_user(:B);
select t.expect('B no ve el vehículo de A', count(*) = 0) from public.garage_vehicles;
with u as (update public.garage_vehicles set name = 'robado' where id = (select id from a_vehicle) returning 1)
select t.expect('B update -> 0 filas', count(*) = 0) from u;
with d as (delete from public.garage_vehicles where id = (select id from a_vehicle) returning 1)
select t.expect('B delete -> 0 filas', count(*) = 0) from d;
select t.expect('B RPC sobre A -> null', public.increment_transform((select id from a_vehicle)) is null);
select t.expect_error('B inserta con user_id de A', $$insert into public.garage_vehicles (user_id, name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'intruso', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '42501');
reset role;
select t.expect('A intacto tras B', name = 'Furgón Ñandú ágil' and transform_count = 2) from public.garage_vehicles where id = (select id from a_vehicle);

-- ---------------------------------------------------------------- updated_at
set role authenticated;
select t.as_user(:A);
update public.garage_vehicles set name = 'Renombrado' where id = (select id from a_vehicle);
select t.expect('updated_at avanza en update', g.updated_at > a.updated_at and g.updated_at > g.created_at) from public.garage_vehicles g join a_vehicle a using (id);
reset role;

-- ---------------------------------------------------------------- checks
set role authenticated;
select t.as_user(:A);
select t.expect_error('nombre vacío', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('nombre solo espacios', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('   ', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('nombre sin recortar', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values (' Rayo ', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('nombre de 41', format($$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values (%L, 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, repeat('á', 41)), '23514');
select t.expect_error('vehículo inválido', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'boat', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('vehículo en mayúsculas', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'CAR', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('acabado inválido', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'mate', '#000000', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('color sin #', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'neon', 'E4573D', '#000000', '#000000', '#000000')$$, '23514');
select t.expect_error('color de 3 dígitos', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'neon', '#000000', '#abc', '#000000', '#000000')$$, '23514');
select t.expect_error('color no hex', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'neon', '#000000', '#000000', '#GGGGGG', '#000000')$$, '23514');
select t.expect_error('color con salto de línea', format($$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'neon', '#000000', '#000000', '#000000', %L)$$, E'#000000\n'), '23514');
select t.expect_error('color de 8 dígitos', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('x', 'car', 'neon', '#000000', '#000000', '#000000', '#00000000')$$, '23514');
select t.expect_error('contador negativo', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights, transform_count) values ('x', 'car', 'neon', '#000000', '#000000', '#000000', '#000000', -1)$$, '23514');
select t.expect_error('nombre nulo', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values (null, 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, '23502');
-- Válidos: 40 caracteres con acentos, emoji (1 carácter), minúsculas y mayúsculas, los siete acabados y los cuatro vehículos.
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
values (repeat('é', 40), 'bike', 'low-poly-plano', '#abcdef', '#ABCDEF', '#aBcDeF', '#000000'),
       ('Rayo 🚀', 'truck', 'comic', '#000000', '#000000', '#000000', '#000000'),
       ('a', 'jet', 'neon', '#000000', '#000000', '#000000', '#000000'),
       ('b', 'car', 'juguete', '#000000', '#000000', '#000000', '#000000'),
       ('c', 'car', 'industrial', '#000000', '#000000', '#000000', '#000000'),
       ('d', 'car', 'infernal', '#000000', '#000000', '#000000', '#000000');
select t.expect('A tiene 7 vehículos', count(*) = 7) from public.garage_vehicles;
reset role;

-- ---------------------------------------------------------------- límite 20
set role authenticated;
select t.as_user(:A);
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
select 'Lote ' || g, 'car', 'neon', '#000000', '#000000', '#000000', '#000000' from generate_series(1, 12) g;
select t.expect('A tiene 19', count(*) = 19) from public.garage_vehicles;
select t.expect_error('inserción múltiple que cruza el límite (2 con 19)', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) select 'Multi ' || g, 'car', 'neon', '#000000', '#000000', '#000000', '#000000' from generate_series(1, 2) g$$, 'MS020');
select t.expect('sigue en 19 tras el rechazo', count(*) = 19) from public.garage_vehicles;
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
values ('Vigésimo', 'car', 'neon', '#000000', '#000000', '#000000', '#000000');
select t.expect('A tiene 20', count(*) = 20) from public.garage_vehicles;
select t.expect_error('el 21 falla', $$insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights) values ('Vigésimo primero', 'car', 'neon', '#000000', '#000000', '#000000', '#000000')$$, 'MS020');
-- B no se ve afectado por el límite de A.
select t.as_user(:B);
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
values ('De B', 'jet', 'infernal', '#000000', '#000000', '#000000', '#000000');
select t.expect('B tiene 1', count(*) = 1) from public.garage_vehicles;
reset role;

\set VERBOSITY verbose
set role authenticated;
select t.as_user(:A);
\echo '--- mensaje del límite tal como lo vería el cliente:'
\set ON_ERROR_STOP off
insert into public.garage_vehicles (name, vehicle, finish, color_body, color_detail, color_accent, color_lights)
values ('Vigésimo primero', 'car', 'neon', '#000000', '#000000', '#000000', '#000000');
\set ON_ERROR_STOP on
\set VERBOSITY default
reset role;

-- ---------------------------------------------------------------- cascada
delete from auth.users where id = :A;
select t.expect('borrar el usuario borra su hangar', count(*) = 0) from public.garage_vehicles where user_id = :A::uuid;
select t.expect('el hangar de B sigue', count(*) = 1) from public.garage_vehicles where user_id = :B::uuid;

\echo 'TODAS LAS COMPROBACIONES SECUENCIALES OK'

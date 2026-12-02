-- Simulación mínima de Supabase para probar la migración en un Postgres local (ver README.md):
-- roles, esquema auth y los privilegios por defecto de un proyecto existente (todo concedido
-- a anon y authenticated), para comprobar que la migración los revoca.
\set ON_ERROR_STOP on

create role anon nologin noinherit;
create role authenticated nologin noinherit;
grant anon, authenticated to postgres;

create schema auth;
grant usage on schema auth to anon, authenticated;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

create function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;

grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@example.test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@example.test'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'c@example.test');

-- Utilidades de prueba (esquema t).
create schema t;
grant usage on schema t to anon, authenticated;

-- Ejecuta `sql` con el rol actual y exige un error con SQLSTATE `code`.
create function t.expect_error(label text, sql text, code text) returns void
language plpgsql as $$
begin
  execute sql;
  raise exception 'FALLO [%]: no hubo error (se esperaba %)', label, code;
exception
  when others then
    if sqlerrm like 'FALLO [%' then raise; end if;
    if sqlstate <> code then
      raise exception 'FALLO [%]: SQLSTATE % (%), se esperaba %', label, sqlstate, sqlerrm, code;
    end if;
    raise notice 'ok  %  -> % %', label, sqlstate, sqlerrm;
end;
$$;

create function t.expect(label text, cond boolean) returns void
language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FALLO [%]', label;
  end if;
  raise notice 'ok  %', label;
end;
$$;
grant execute on all functions in schema t to anon, authenticated;

create function t.as_user(uid text) returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false);
$$;
grant execute on function t.as_user(text) to anon, authenticated;

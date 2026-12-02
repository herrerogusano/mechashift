-- Hangar personal: hasta 20 vehículos por usuario.
--
-- Seguridad: RLS con cuatro políticas por operación, restringidas a
-- `authenticated` y a las filas propias; permisos explícitos (nada para
-- `anon`); ninguna función `security definer`; `search_path` vacío en todas
-- las funciones. Las reglas de los campos coinciden con la validación del
-- cliente en `src/lib/garage/schema.ts`.

-- ---------------------------------------------------------------------------
-- Tabla
-- ---------------------------------------------------------------------------

create table public.garage_vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  vehicle text not null,
  finish text not null,
  color_body text not null,
  color_detail text not null,
  color_accent text not null,
  color_lights text not null,
  transform_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Nombre de 1 a 40 caracteres, guardado ya recortado (el cliente recorta antes de enviar).
  constraint garage_vehicles_name_check
    check (name = btrim(name) and char_length(name) between 1 and 40),
  constraint garage_vehicles_vehicle_check
    check (vehicle in ('car', 'bike', 'truck', 'jet')),
  constraint garage_vehicles_finish_check
    check (finish in ('low-poly-plano', 'metalico-pulido', 'comic', 'neon', 'juguete', 'industrial', 'infernal')),
  constraint garage_vehicles_color_body_check
    check (color_body ~ '^#[0-9A-Fa-f]{6}$'),
  constraint garage_vehicles_color_detail_check
    check (color_detail ~ '^#[0-9A-Fa-f]{6}$'),
  constraint garage_vehicles_color_accent_check
    check (color_accent ~ '^#[0-9A-Fa-f]{6}$'),
  constraint garage_vehicles_color_lights_check
    check (color_lights ~ '^#[0-9A-Fa-f]{6}$'),
  constraint garage_vehicles_transform_count_check
    check (transform_count >= 0)
);

comment on table public.garage_vehicles is 'Hangar personal de MechaShift: vehículo, acabado y colores guardados por cada usuario (máximo 20).';

create index garage_vehicles_user_id_idx on public.garage_vehicles (user_id);

-- ---------------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------------

alter table public.garage_vehicles enable row level security;

revoke all on table public.garage_vehicles from anon, authenticated;
grant select, insert, update, delete on table public.garage_vehicles to authenticated;

create policy "garage_vehicles_select_own"
on public.garage_vehicles
for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "garage_vehicles_insert_own"
on public.garage_vehicles
for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "garage_vehicles_update_own"
on public.garage_vehicles
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "garage_vehicles_delete_own"
on public.garage_vehicles
for delete
to authenticated
using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------

create function public.garage_vehicles_set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.garage_vehicles_set_updated_at() from public, anon, authenticated;

create trigger garage_vehicles_set_updated_at
before update on public.garage_vehicles
for each row
execute function public.garage_vehicles_set_updated_at();

-- ---------------------------------------------------------------------------
-- Límite de 20 vehículos por usuario
-- ---------------------------------------------------------------------------
--
-- Un bloqueo consultivo por usuario, de transacción, serializa las inserciones
-- concurrentes del mismo usuario: la segunda espera a que la primera confirme
-- y su recuento (nueva instantánea en READ COMMITTED, el nivel de la Data API)
-- ya incluye la fila confirmada. Como la función es `security invoker`, el
-- recuento pasa por RLS: un usuario solo cuenta sus filas, y una inserción con
-- el `user_id` de otro la rechaza después la política de insert.
--
-- Error para el cliente: SQLSTATE `MS020`, mensaje `garage_limit_reached`.

create function public.garage_vehicles_enforce_limit()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  vehicle_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('public.garage_vehicles'),
    pg_catalog.hashtext(new.user_id::text)
  );

  select count(*) into vehicle_count
  from public.garage_vehicles
  where user_id = new.user_id;

  if vehicle_count >= 20 then
    raise exception using
      errcode = 'MS020',
      message = 'garage_limit_reached',
      detail = 'El hangar admite como máximo 20 vehículos por usuario.',
      hint = 'Borra un vehículo del hangar antes de guardar otro.';
  end if;

  return new;
end;
$$;

revoke execute on function public.garage_vehicles_enforce_limit() from public, anon, authenticated;

create trigger garage_vehicles_enforce_limit
before insert on public.garage_vehicles
for each row
execute function public.garage_vehicles_enforce_limit();

-- ---------------------------------------------------------------------------
-- RPC: contador de transformaciones
-- ---------------------------------------------------------------------------
--
-- Incrementa en 1 el contador de un vehículo propio y devuelve el nuevo valor.
-- Con un id ajeno o inexistente no actualiza nada y devuelve `null` (RLS y la
-- condición explícita sobre `user_id`).

create function public.increment_transform(vehicle_id uuid)
returns integer
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.garage_vehicles
     set transform_count = transform_count + 1
   where id = increment_transform.vehicle_id
     and user_id = (select auth.uid())
  returning transform_count;
$$;

revoke execute on function public.increment_transform(uuid) from public, anon;
grant execute on function public.increment_transform(uuid) to authenticated;

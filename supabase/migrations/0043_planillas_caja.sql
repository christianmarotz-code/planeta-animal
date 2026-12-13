-- Planilla de caja por turno: la hoja de papel que se completa al cerrar cada caja,
-- con cuánto entró por cada medio de pago. Complementa a cierres_caja (0041), que
-- guarda el total vendido según el archivo de MyVete pero no la forma de pago; así se
-- puede cruzar lo vendido con lo cobrado.
--
-- caja_inicial: efectivo con el que arranca el turno.
-- sube:         efectivo que se retira de la caja para guardarlo.
-- queda:        efectivo que queda como caja inicial del próximo turno.
-- egresos:      pagos en efectivo hechos desde la caja.
-- montos:       lo cobrado por cada medio que no es efectivo, como objeto
--               { "visa_debito": 85000, "mp_qr": 394500, ... }. La lista de medios
--               válidos vive en lib/cierres/medios.ts.
-- transferencias: transferencias recibidas a nombre de un usuario del sistema, como
--               [{ "perfil_id": "<uuid>", "nombre": "Oriana", "monto": 12000 }]. El nombre
--               se guarda tal como estaba al cargar, para que el historial no cambie.
-- entregas:     "observaciones" de la planilla: efectivo entregado a una persona,
--               como [{ "persona": "Jorgelina", "monto": 18500 }].
--
-- El efectivo cobrado no se guarda: se deduce de
-- sube + queda + egresos + entregas - caja_inicial.
--
-- Permisos: cualquier usuario logueado carga y ve planillas (las completa quien está
-- en el mostrador); corregir o borrar es solo del administrador.

create table planillas_caja (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  turno text not null check (turno in ('manana', 'tarde', 'unica')),
  caja_inicial numeric not null default 0 check (caja_inicial >= 0),
  sube numeric not null default 0 check (sube >= 0),
  queda numeric not null default 0 check (queda >= 0),
  egresos numeric not null default 0 check (egresos >= 0),
  montos jsonb not null default '{}' check (jsonb_typeof(montos) = 'object'),
  transferencias jsonb not null default '[]' check (jsonb_typeof(transferencias) = 'array'),
  entregas jsonb not null default '[]' check (jsonb_typeof(entregas) = 'array'),
  notas text check (char_length(notas) <= 1000),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (fecha, turno)
);

alter table planillas_caja enable row level security;

create policy "planillas_caja_lectura" on planillas_caja
  for select to authenticated using (true);
create policy "planillas_caja_insertar" on planillas_caja
  for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "planillas_caja_actualizar_admin" on planillas_caja
  for update to authenticated
  using (exists (select 1 from perfiles where id = (select auth.uid()) and rol = 'administrador'))
  with check (exists (select 1 from perfiles where id = (select auth.uid()) and rol = 'administrador'));
create policy "planillas_caja_borrar_admin" on planillas_caja
  for delete to authenticated
  using (exists (select 1 from perfiles where id = (select auth.uid()) and rol = 'administrador'));

revoke all on planillas_caja from anon;

-- Cada usuario solo puede leer su propio perfil (0006). Para elegir a quién se le hizo
-- una transferencia, la planilla necesita la lista de nombres: esta función devuelve
-- solo id y nombre (sin rol ni email) a cualquier usuario logueado.
create or replace function personas_caja()
returns table (id uuid, nombre text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nombre from public.perfiles p
  where auth.uid() is not null and coalesce(trim(p.nombre), '') <> ''
  order by p.nombre
$$;

revoke all on function personas_caja() from public, anon;
grant execute on function personas_caja() to authenticated;

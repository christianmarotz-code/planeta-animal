-- Cierres de caja diarios con el archivo de ventas exportado de MyVete.
--
-- Cada día el local cierra sus cajas en MyVete, baja el archivo de ventas (CSV) y lo sube
-- acá. Cajas por día:
--   * lunes a viernes: 'manana' (9 a 14) y 'tarde' (14 a 19)
--   * sábado: 'unica' (9 a 14)
--   * feriado: 'unica' (10 a 14), marcado a mano
--   * domingo: no se trabaja
-- El archivo trae comprobante, cliente, vendedor, fecha, importe y estado. No trae
-- productos ni forma de pago, así que estas ventas NO tocan el stock: solo registran
-- la plata. La tabla `ventas` (carga manual con ítems) queda como está.
--
-- Permisos (decisión de Nacho): cualquier usuario logueado sube cierres y marca días
-- como feriado / no trabajado; borrar un cierre ya cargado es solo del administrador.

create table dias_caja (
  fecha date primary key,
  tipo text not null check (tipo in ('feriado', 'no_trabajado')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table cierres_caja (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  turno text not null check (turno in ('manana', 'tarde', 'unica')),
  total numeric not null default 0,
  cantidad_ventas integer not null default 0,
  cantidad_anuladas integer not null default 0,
  archivo_nombre text check (char_length(archivo_nombre) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (fecha, turno)
);

create table ventas_myvete (
  id uuid primary key default gen_random_uuid(),
  cierre_id uuid not null references cierres_caja(id) on delete cascade,
  comprobante text not null unique check (char_length(comprobante) <= 50),
  cliente text check (char_length(cliente) <= 200),
  vendedor text check (char_length(vendedor) <= 200),
  fecha date not null,
  importe numeric not null,
  estado text not null check (char_length(estado) <= 50)
);

create index ventas_myvete_cierre_idx on ventas_myvete (cierre_id);
create index cierres_caja_fecha_idx on cierres_caja (fecha);

alter table dias_caja enable row level security;
alter table cierres_caja enable row level security;
alter table ventas_myvete enable row level security;

-- Lectura para cualquier usuario logueado. La escritura pasa solo por las funciones
-- de abajo (no hay políticas de insert/update/delete).
create policy "dias_caja_lectura" on dias_caja for select to authenticated using (true);
create policy "cierres_caja_lectura" on cierres_caja for select to authenticated using (true);
create policy "ventas_myvete_lectura" on ventas_myvete for select to authenticated using (true);

revoke all on dias_caja, cierres_caja, ventas_myvete from anon;

-- Registra el cierre de una caja con las ventas del archivo.
-- payload: { fecha, turno, feriado: bool, archivo_nombre,
--            ventas: [{ comprobante, cliente, vendedor, fecha, importe, estado }] }
-- Si feriado = true, marca el día como feriado (y la caja tiene que ser 'unica').
create or replace function registrar_cierre_caja(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fecha date;
  v_turno text;
  v_feriado boolean;
  v_dow integer;
  v_tipo_dia text;
  v_cierre_id uuid;
  v_venta jsonb;
  v_repetidos integer;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  v_fecha := (payload->>'fecha')::date;
  v_turno := payload->>'turno';
  v_feriado := coalesce((payload->>'feriado')::boolean, false);

  if v_fecha is null or v_turno is null then
    raise exception 'Falta el día o la caja';
  end if;
  v_dow := extract(isodow from v_fecha);
  if v_fecha > (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    raise exception 'No se puede cerrar la caja de un día que todavía no llegó';
  end if;
  if coalesce(jsonb_array_length(payload->'ventas'), 0) = 0 then
    raise exception 'El archivo no tiene ventas';
  end if;
  if jsonb_array_length(payload->'ventas') > 2000 then
    raise exception 'El archivo tiene demasiadas filas';
  end if;

  -- Marca de feriado pedida en el formulario de carga.
  if v_feriado then
    if exists (select 1 from public.cierres_caja where fecha = v_fecha and turno <> 'unica') then
      raise exception 'Ese día ya tiene cajas de mañana o tarde cargadas: no puede ser feriado';
    end if;
    insert into public.dias_caja (fecha, tipo, created_by)
    values (v_fecha, 'feriado', auth.uid())
    on conflict (fecha) do update set tipo = 'feriado', created_by = auth.uid(), created_at = now();
  end if;

  select tipo into v_tipo_dia from public.dias_caja where fecha = v_fecha;

  if v_tipo_dia = 'no_trabajado' then
    raise exception 'Ese día está marcado como "no se trabajó". Desmarcalo antes de cargar la caja';
  end if;

  -- Qué caja corresponde a cada día.
  if v_tipo_dia = 'feriado' or v_dow in (6, 7) then
    if v_turno <> 'unica' then
      raise exception 'Ese día tiene una sola caja';
    end if;
  elsif v_turno not in ('manana', 'tarde') then
    raise exception 'De lunes a viernes hay que elegir caja de la mañana o de la tarde';
  end if;

  if exists (select 1 from public.cierres_caja where fecha = v_fecha and turno = v_turno) then
    raise exception 'Esa caja ya está cerrada. Si hay que corregirla, pedile al administrador que la borre';
  end if;

  select count(*) into v_repetidos
  from jsonb_array_elements(payload->'ventas') e
  join public.ventas_myvete vm on vm.comprobante = e->>'comprobante';
  if v_repetidos > 0 then
    raise exception 'Hay % comprobantes de este archivo que ya estaban cargados en otra caja', v_repetidos;
  end if;

  insert into public.cierres_caja (fecha, turno, archivo_nombre, created_by)
  values (v_fecha, v_turno, left(payload->>'archivo_nombre', 200), auth.uid())
  returning id into v_cierre_id;

  for v_venta in select * from jsonb_array_elements(payload->'ventas')
  loop
    if (v_venta->>'fecha')::date <> v_fecha then
      raise exception 'El comprobante % es de otro día (%)', v_venta->>'comprobante', v_venta->>'fecha';
    end if;
    insert into public.ventas_myvete (cierre_id, comprobante, cliente, vendedor, fecha, importe, estado)
    values (
      v_cierre_id,
      v_venta->>'comprobante',
      nullif(v_venta->>'cliente', ''),
      nullif(v_venta->>'vendedor', ''),
      (v_venta->>'fecha')::date,
      (v_venta->>'importe')::numeric,
      upper(coalesce(v_venta->>'estado', ''))
    );
  end loop;

  -- Totales calculados acá, nunca desde el payload. Solo suman los EMITIDO.
  update public.cierres_caja c
  set total = coalesce((select sum(importe) from public.ventas_myvete where cierre_id = c.id and estado = 'EMITIDO'), 0),
      cantidad_ventas = (select count(*) from public.ventas_myvete where cierre_id = c.id and estado = 'EMITIDO'),
      cantidad_anuladas = (select count(*) from public.ventas_myvete where cierre_id = c.id and estado <> 'EMITIDO')
  where c.id = v_cierre_id;

  return v_cierre_id;
end;
$$;

-- Marca o desmarca un día como feriado / no trabajado. p_tipo null = desmarcar.
create or replace function marcar_dia_caja(p_fecha date, p_tipo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if p_fecha is null then
    raise exception 'Falta el día';
  end if;

  if p_tipo is null then
    if (select tipo from public.dias_caja where fecha = p_fecha) = 'feriado'
       and exists (select 1 from public.cierres_caja where fecha = p_fecha) then
      raise exception 'Ese feriado ya tiene la caja cargada. Para cambiarlo, el administrador tiene que borrar el cierre';
    end if;
    delete from public.dias_caja where fecha = p_fecha;
    return;
  end if;

  if p_tipo not in ('feriado', 'no_trabajado') then
    raise exception 'Tipo de día inválido';
  end if;
  if p_tipo = 'no_trabajado' and exists (select 1 from public.cierres_caja where fecha = p_fecha) then
    raise exception 'Ese día ya tiene cajas cargadas: no se puede marcar como no trabajado';
  end if;
  if p_tipo = 'feriado' and exists (select 1 from public.cierres_caja where fecha = p_fecha and turno <> 'unica') then
    raise exception 'Ese día ya tiene cajas de mañana o tarde cargadas: no puede ser feriado';
  end if;

  insert into public.dias_caja (fecha, tipo, created_by)
  values (p_fecha, p_tipo, auth.uid())
  on conflict (fecha) do update set tipo = excluded.tipo, created_by = auth.uid(), created_at = now();
end;
$$;

-- Borra un cierre (y sus ventas) para poder subirlo de nuevo. Solo administrador.
create or replace function borrar_cierre_caja(p_cierre_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;
  if not exists (select 1 from public.perfiles where id = auth.uid() and rol = 'administrador') then
    raise exception 'Solo un administrador puede hacer esto';
  end if;
  delete from public.cierres_caja where id = p_cierre_id;
  if not found then
    raise exception 'Ese cierre no existe';
  end if;
end;
$$;

revoke execute on function registrar_cierre_caja(jsonb) from public, anon;
revoke execute on function marcar_dia_caja(date, text) from public, anon;
revoke execute on function borrar_cierre_caja(uuid) from public, anon;
grant execute on function registrar_cierre_caja(jsonb) to authenticated;
grant execute on function marcar_dia_caja(date, text) to authenticated;
grant execute on function borrar_cierre_caja(uuid) to authenticated;

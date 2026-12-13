-- Carga de cierres de caja por semana o por mes con un solo archivo de MyVete.
--
-- El archivo de varios días no trae la hora, así que de lunes a viernes no se puede
-- separar la caja de la mañana de la de la tarde: esos días se guardan como una caja
-- 'dia' (día completo). Sábado y feriado siguen siendo 'unica'.
-- Reglas acordadas con Nacho (dic 2026):
--   * días que ya tenían alguna caja cerrada se saltean (no se pisan)
--   * días de lunes a sábado sin ventas en el archivo quedan como "no se trabajó"
--   * los feriados del período se marcan en la misma carga

alter table cierres_caja drop constraint cierres_caja_turno_check;
alter table cierres_caja add constraint cierres_caja_turno_check
  check (turno in ('manana', 'tarde', 'unica', 'dia'));

-- Cierre de una caja (igual que en 0041): ahora tampoco deja sumar mañana o tarde
-- a un día que ya se cerró completo.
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

  if exists (select 1 from public.cierres_caja where fecha = v_fecha and (turno = v_turno or turno = 'dia')) then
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

-- payload: { desde, hasta, archivo_nombre, feriados: [fecha, ...],
--            ventas: [{ comprobante, cliente, vendedor, fecha, importe, estado }] }
-- Devuelve { cerrados, salteados, no_trabajados } con las fechas de cada grupo.
create or replace function registrar_cierres_periodo(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_desde date;
  v_hasta date;
  v_dia date;
  v_dow integer;
  v_tipo text;
  v_turno text;
  v_cierre_id uuid;
  v_feriado text;
  v_fuera integer;
  v_repetidos integer;
  v_cerrados jsonb := '[]'::jsonb;
  v_salteados jsonb := '[]'::jsonb;
  v_no_trabajados jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  v_desde := (payload->>'desde')::date;
  v_hasta := (payload->>'hasta')::date;
  if v_desde is null or v_hasta is null or v_hasta < v_desde then
    raise exception 'El período no es válido';
  end if;
  if v_hasta - v_desde > 31 then
    raise exception 'El período no puede ser de más de un mes';
  end if;
  if v_hasta > (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    raise exception 'El período no puede incluir días que todavía no llegaron';
  end if;
  if coalesce(jsonb_array_length(payload->'ventas'), 0) > 20000 then
    raise exception 'El archivo tiene demasiadas filas';
  end if;

  select count(*) into v_fuera
  from jsonb_array_elements(coalesce(payload->'ventas', '[]'::jsonb)) e
  where (e->>'fecha')::date not between v_desde and v_hasta;
  if v_fuera > 0 then
    raise exception 'Hay % ventas del archivo que no son de este período', v_fuera;
  end if;

  -- Feriados marcados en la carga (solo días sin cajas cerradas).
  for v_feriado in select jsonb_array_elements_text(coalesce(payload->'feriados', '[]'::jsonb))
  loop
    v_dia := v_feriado::date;
    if v_dia not between v_desde and v_hasta then
      raise exception 'El feriado % no es de este período', v_dia;
    end if;
    if not exists (select 1 from public.cierres_caja where fecha = v_dia) then
      insert into public.dias_caja (fecha, tipo, created_by)
      values (v_dia, 'feriado', auth.uid())
      on conflict (fecha) do update set tipo = 'feriado', created_by = auth.uid(), created_at = now();
    end if;
  end loop;

  v_dia := v_desde;
  while v_dia <= v_hasta loop
    v_dow := extract(isodow from v_dia);

    if exists (select 1 from public.cierres_caja where fecha = v_dia) then
      v_salteados := v_salteados || to_jsonb(v_dia);
    elsif not exists (
      select 1 from jsonb_array_elements(coalesce(payload->'ventas', '[]'::jsonb)) e
      where (e->>'fecha')::date = v_dia
    ) then
      -- Sin ventas: de lunes a sábado (feriado incluido) queda como "no se trabajó".
      if v_dow <> 7 then
        insert into public.dias_caja (fecha, tipo, created_by)
        values (v_dia, 'no_trabajado', auth.uid())
        on conflict (fecha) do update set tipo = 'no_trabajado', created_by = auth.uid(), created_at = now();
        v_no_trabajados := v_no_trabajados || to_jsonb(v_dia);
      end if;
    else
      v_tipo := null;
      select tipo into v_tipo from public.dias_caja where fecha = v_dia;
      if v_tipo = 'no_trabajado' then
        -- Hubo ventas: el día sí se trabajó.
        delete from public.dias_caja where fecha = v_dia;
        v_tipo := null;
      end if;
      v_turno := case when v_tipo = 'feriado' or v_dow in (6, 7) then 'unica' else 'dia' end;

      select count(*) into v_repetidos
      from jsonb_array_elements(payload->'ventas') e
      join public.ventas_myvete vm on vm.comprobante = e->>'comprobante'
      where (e->>'fecha')::date = v_dia;
      if v_repetidos > 0 then
        raise exception 'Hay % comprobantes del % que ya estaban cargados en otra caja', v_repetidos, v_dia;
      end if;

      insert into public.cierres_caja (fecha, turno, archivo_nombre, created_by)
      values (v_dia, v_turno, left(payload->>'archivo_nombre', 200), auth.uid())
      returning id into v_cierre_id;

      insert into public.ventas_myvete (cierre_id, comprobante, cliente, vendedor, fecha, importe, estado)
      select v_cierre_id, e->>'comprobante', nullif(e->>'cliente', ''), nullif(e->>'vendedor', ''),
             v_dia, (e->>'importe')::numeric, upper(coalesce(e->>'estado', ''))
      from jsonb_array_elements(payload->'ventas') e
      where (e->>'fecha')::date = v_dia;

      update public.cierres_caja c
      set total = coalesce((select sum(importe) from public.ventas_myvete where cierre_id = c.id and estado = 'EMITIDO'), 0),
          cantidad_ventas = (select count(*) from public.ventas_myvete where cierre_id = c.id and estado = 'EMITIDO'),
          cantidad_anuladas = (select count(*) from public.ventas_myvete where cierre_id = c.id and estado <> 'EMITIDO')
      where c.id = v_cierre_id;

      v_cerrados := v_cerrados || to_jsonb(v_dia);
    end if;

    v_dia := v_dia + 1;
  end loop;

  return jsonb_build_object(
    'cerrados', v_cerrados,
    'salteados', v_salteados,
    'no_trabajados', v_no_trabajados
  );
end;
$$;

revoke execute on function registrar_cierre_caja(jsonb) from public, anon;
revoke execute on function registrar_cierres_periodo(jsonb) from public, anon;
grant execute on function registrar_cierre_caja(jsonb) to authenticated;
grant execute on function registrar_cierres_periodo(jsonb) to authenticated;

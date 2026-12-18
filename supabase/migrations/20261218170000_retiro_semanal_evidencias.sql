begin;

create schema kja_retiro;
revoke all on schema kja_retiro from public, anon, authenticated;

create table kja_retiro.avisos (
  usuario uuid primary key,
  activo boolean not null
);

create table kja_retiro.lotes (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null,
  desde date not null,
  hasta date not null check (hasta >= desde),
  creado_at timestamptz not null default now(),
  cerrado_at timestamptz,
  corte_confirmado boolean not null default false,
  turno uuid,
  turno_hasta timestamptz
);

create unique index retiro_un_lote_abierto on kja_retiro.lotes ((true)) where cerrado_at is null;

create table kja_retiro.archivos (
  lote uuid not null references kja_retiro.lotes(id),
  bucket text not null,
  ruta text not null,
  objeto uuid not null,
  bytes bigint not null,
  creado_at timestamptz not null,
  actualizado_at timestamptz not null,
  huella text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'retirado', 'omitido')),
  turno uuid,
  operador uuid,
  primary key (lote, bucket, ruta)
);

create function kja_retiro.ventana(p_instante timestamptz)
returns table (abierta boolean, hasta date)
language sql stable set search_path = '' as $$
  select extract(isodow from lima) >= 5, date_trunc('week', lima)::date - 1
  from (select p_instante at time zone 'America/Lima' as lima) reloj;
$$;

-- Cada objeto debe estar vinculado exclusivamente a fechas del rango.
-- La consulta usa metadatos de Storage y conserva todas las filas de negocio.
create function kja_retiro.candidatos(p_desde date, p_hasta date, p_bucket text, p_rutas text[])
returns table (
  bucket text, ruta text, objeto uuid, bytes bigint,
  creado_at timestamptz, actualizado_at timestamptz, huella text
)
language sql stable set search_path = '' set timezone = 'UTC' as $$
  with vinculados as (
    select 'asis-evidencias'::text bucket, r.evidencia_path ruta
    from public.asis_registros r
    where (p_bucket is null or p_bucket = 'asis-evidencias')
      and r.fecha between p_desde and p_hasta and r.evidencia_path is not null
      and (p_rutas is null or r.evidencia_path = any(p_rutas))
    union
    select 'asis-cierre-evidencias', f.path
    from public.asis_entrega_archivos f join public.asis_entregas_diarias e on e.id = f.entrega_id
    where (p_bucket is null or p_bucket = 'asis-cierre-evidencias')
      and e.fecha between p_desde and p_hasta and f.path is not null
      and (p_rutas is null or f.path = any(p_rutas))
  )
  select v.bucket, v.ruta, o.id,
    (case when o.metadata->>'size' ~ '^[0-9]{1,15}$' then o.metadata->>'size' end)::bigint,
    o.created_at, o.updated_at,
    md5(jsonb_build_array(o.id, o.created_at, o.updated_at, o.metadata)::text)
  from vinculados v join storage.objects o on o.bucket_id = v.bucket and o.name = v.ruta
  where o.metadata->>'size' ~ '^[0-9]{1,15}$' and o.created_at is not null and o.updated_at is not null
    and not exists (
      select 1 from public.asis_archivos_archivados a where a.bucket_id = v.bucket and a.path = v.ruta
        and (a.retiro_tipo <> 'sin_respaldo' or a.retirado_at is not null
          or a.retiro_lote not like 'kja-semanal-%')
    )
    and not exists (
      select 1 from public.asis_registros r where v.bucket = 'asis-evidencias' and r.evidencia_path = v.ruta
        and (r.fecha between p_desde and p_hasta) is not true
    )
    and not exists (
      select 1 from public.asis_entrega_archivos f join public.asis_entregas_diarias e on e.id = f.entrega_id
      where v.bucket = 'asis-cierre-evidencias' and f.path = v.ruta
        and (e.fecha between p_desde and p_hasta) is not true
    );
$$;

create function kja_retiro.resumen(p_lote uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'from', l.desde, 'to', l.hasta, 'done', l.cerrado_at is not null,
    'advanced', l.corte_confirmado, 'count', count(a.ruta), 'bytes', coalesce(sum(a.bytes), 0),
    'pendingBytes', coalesce(sum(a.bytes) filter (where a.estado = 'pendiente'), 0),
    'retired', count(*) filter (where a.estado = 'retirado'),
    'freed', coalesce(sum(a.bytes) filter (where a.estado = 'retirado'), 0),
    'skipped', count(*) filter (where a.estado = 'omitido')
  )
  from kja_retiro.lotes l left join kja_retiro.archivos a on a.lote = l.id
  where l.id = p_lote group by l.id;
$$;

create function public.dash_retiro_semanal(
  p_actor uuid, p_sesion uuid, p_accion text, p_datos jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_abierta boolean;
  v_hasta date;
  v_desde date;
  v_activo boolean;
  v_lote kja_retiro.lotes%rowtype;
  v_candidatos jsonb;
  v_huella text;
  v_bytes bigint;
  v_turno uuid;
  v_bucket text;
  v_rutas text[];
  v_pendientes boolean;
  v_avanzar boolean;
begin
  if not coalesce(kja_admin.autorizado(p_actor, p_sesion), false) then
    raise exception 'Tu sesión no tiene permiso de retiro.' using errcode = '42501';
  end if;
  if p_accion is null or p_accion not in ('status', 'settings', 'preview', 'start', 'claim', 'ack') then
    raise exception 'Operación no válida.' using errcode = '22023';
  end if;
  if p_accion in ('start', 'claim', 'ack') then
    perform pg_advisory_xact_lock(20261218, 62);
  end if;
  select abierta, hasta into v_abierta, v_hasta from kja_retiro.ventana(clock_timestamp());
  select coalesce(max(hasta), date '2026-11-30') + 1 into v_desde from kja_retiro.lotes where corte_confirmado;
  select * into v_lote from kja_retiro.lotes where cerrado_at is null;

  if p_accion = 'settings' then
    if jsonb_typeof(p_datos->'enabled') is distinct from 'boolean' then
      raise exception 'Configuración no válida.' using errcode = '22023';
    end if;
    insert into kja_retiro.avisos values (p_actor, (p_datos->>'enabled')::boolean)
      on conflict (usuario) do update set activo = excluded.activo;
  end if;
  if p_accion in ('status', 'settings') then
    select activo into v_activo from kja_retiro.avisos where usuario = p_actor;
    return jsonb_build_object(
      'enabled', coalesce(v_activo, false), 'open', v_abierta, 'from', v_desde, 'to', v_hasta,
      'job', kja_retiro.resumen(v_lote.id), 'available', v_abierta and (v_lote.id is not null or v_desde <= v_hasta),
      'dayMs', greatest(0, extract(epoch from (
        (((clock_timestamp() at time zone 'America/Lima')::date + 1)::timestamp at time zone 'America/Lima')
          - clock_timestamp())) * 1000)
    );
  end if;

  -- Una confirmación de ausencia puede cerrar un turno iniciado antes de medianoche.
  if p_accion <> 'ack' and not v_abierta then
    raise exception 'El retiro está disponible de viernes a domingo, hora de Lima.' using errcode = '22023';
  end if;

  if p_accion in ('preview', 'start', 'claim') and (
    select count(*) from storage.buckets b
    where b.id in ('asis-evidencias', 'asis-cierre-evidencias')
      and not b.public and upper(b.versioning_status::text) = 'DISABLED'
  ) <> 2 then
    raise exception 'Revisa que los buckets de evidencias sean privados y tengan las versiones desactivadas.' using errcode = '22023';
  end if;

  if p_accion in ('preview', 'start') then
    if v_lote.id is not null then
      if p_accion = 'start' then
        raise exception 'Ya hay un retiro iniciado. Abre su vista previa para continuarlo.' using errcode = '22023';
      end if;
      return kja_retiro.resumen(v_lote.id);
    end if;
    select coalesce(jsonb_agg(to_jsonb(c) order by c.bucket, c.ruta), '[]'), coalesce(sum(c.bytes), 0)
      into v_candidatos, v_bytes
      from kja_retiro.candidatos(v_desde, v_hasta, null, null) c;
    v_huella := md5(jsonb_build_array(p_actor, v_desde, v_hasta, v_candidatos)::text);
    if p_accion = 'preview' then
      return jsonb_build_object('from', v_desde, 'to', v_hasta, 'count', jsonb_array_length(v_candidatos),
        'bytes', v_bytes, 'token', v_huella);
    end if;
    if p_datos->>'confirmation' is distinct from 'ELIMINAR' or p_datos->>'token' is distinct from v_huella
      or jsonb_array_length(v_candidatos) = 0 then
      raise exception 'El lote cambió. Vuelve a abrir la vista previa para confirmarlo.' using errcode = '22023';
    end if;
    insert into kja_retiro.lotes (actor, desde, hasta)
      values (p_actor, v_desde, v_hasta) returning * into v_lote;
    insert into kja_retiro.archivos (lote, bucket, ruta, objeto, bytes, creado_at, actualizado_at, huella)
      select v_lote.id, c.bucket, c.ruta, c.objeto, c.bytes, c.creado_at, c.actualizado_at, c.huella
      from jsonb_to_recordset(v_candidatos) c(
        bucket text, ruta text, objeto uuid, bytes bigint, creado_at timestamptz, actualizado_at timestamptz, huella text
      );
    return kja_retiro.resumen(v_lote.id);
  end if;

  if v_lote.id is null or p_datos->>'id' is distinct from v_lote.id::text then
    raise exception 'Vuelve a abrir la vista previa del retiro.' using errcode = '22023';
  end if;

  -- Recupera confirmaciones perdidas tras un DELETE. Solo marca rutas de este lote.
  if p_accion = 'ack' or v_lote.turno_hasta is null or v_lote.turno_hasta <= clock_timestamp() then
    if p_accion = 'ack' and (v_lote.turno is null or p_datos->>'claim' is distinct from v_lote.turno::text) then
      raise exception 'El turno del lote ya cambió.' using errcode = '22023';
    end if;
    with confirmados as (
      update public.asis_archivos_archivados a
      set retirado_at = coalesce(a.retirado_at, clock_timestamp())
      from kja_retiro.archivos f
      where f.lote = v_lote.id and f.estado = 'pendiente'
        and (p_accion <> 'ack' or f.turno = v_lote.turno)
        and a.bucket_id = f.bucket and a.path = f.ruta and a.objeto_id = f.objeto
        and a.retiro_lote = 'kja-semanal-' || v_lote.id
        and not exists (select 1 from storage.objects o where o.bucket_id = f.bucket and o.name = f.ruta)
      returning a.bucket_id, a.path
    )
    update kja_retiro.archivos f set estado = 'retirado'
      from confirmados c where f.lote = v_lote.id and f.bucket = c.bucket_id and f.ruta = c.path;
    update kja_retiro.lotes set turno = null, turno_hasta = null where id = v_lote.id;
  else
    return kja_retiro.resumen(v_lote.id) || jsonb_build_object('busy', true);
  end if;

  if p_accion = 'claim' then
    select bucket into v_bucket from kja_retiro.archivos
      where lote = v_lote.id and estado = 'pendiente' order by bucket, ruta limit 1;
    if v_bucket is not null then
      select array_agg(ruta) into v_rutas from (
        select ruta from kja_retiro.archivos
        where lote = v_lote.id and bucket = v_bucket and estado = 'pendiente' order by ruta limit 100
      ) tramo;
      v_turno := gen_random_uuid();
      with vigentes as materialized (
        select ruta, objeto, huella from kja_retiro.candidatos(v_lote.desde, v_lote.hasta, v_bucket, v_rutas)
      )
      update kja_retiro.archivos f set
        turno = v_turno,
        operador = p_actor,
        estado = case when exists (
          select 1 from vigentes v where v.ruta = f.ruta and v.objeto = f.objeto and v.huella = f.huella
        ) then 'pendiente' else 'omitido' end
      where f.lote = v_lote.id and f.bucket = v_bucket and f.ruta = any(v_rutas);

      delete from public.asis_archivos_archivados a using kja_retiro.archivos f
        where f.lote = v_lote.id and f.turno = v_turno and f.estado = 'omitido'
          and a.bucket_id = f.bucket and a.path = f.ruta and a.retiro_lote = 'kja-semanal-' || v_lote.id
          and a.retirado_at is null;
      insert into public.asis_archivos_archivados (
        bucket_id, path, objeto_id, bytes, objeto_creado_at, objeto_actualizado_at,
        retiro_tipo, retiro_lote, sha256, respaldo_id, respaldado_at
      )
      select bucket, ruta, objeto, bytes, creado_at, actualizado_at,
        'sin_respaldo', 'kja-semanal-' || v_lote.id, null, null, null
      from kja_retiro.archivos where lote = v_lote.id and turno = v_turno and estado = 'pendiente'
      on conflict (bucket_id, path) do nothing;
      update kja_retiro.archivos f set estado = 'omitido'
        where f.lote = v_lote.id and f.turno = v_turno and f.estado = 'pendiente'
          and not exists (
            select 1 from public.asis_archivos_archivados a
            where a.bucket_id = f.bucket and a.path = f.ruta and a.objeto_id = f.objeto
              and a.retiro_lote = 'kja-semanal-' || v_lote.id and a.retirado_at is null
          );
      select array_agg(ruta order by ruta) into v_rutas from kja_retiro.archivos
        where lote = v_lote.id and turno = v_turno and estado = 'pendiente';
      if v_rutas is not null then
        update kja_retiro.lotes set turno = v_turno, turno_hasta = clock_timestamp() + interval '60 seconds'
          where id = v_lote.id;
        return kja_retiro.resumen(v_lote.id) || jsonb_build_object('claim', v_turno, 'bucket', v_bucket, 'paths', v_rutas);
      end if;
    end if;
  end if;

  select exists (select 1 from kja_retiro.archivos where lote = v_lote.id and estado = 'pendiente') into v_pendientes;
  if not v_pendientes then
    v_avanzar := not exists (select 1 from kja_retiro.archivos where lote = v_lote.id and estado = 'omitido')
      and not exists (select 1 from kja_retiro.candidatos(v_lote.desde, v_lote.hasta, null, null));
    update kja_retiro.lotes set cerrado_at = clock_timestamp(), corte_confirmado = v_avanzar where id = v_lote.id;
  end if;
  return kja_retiro.resumen(v_lote.id) || jsonb_build_object(
    'incomplete', p_accion = 'ack' and exists (
      select 1 from kja_retiro.archivos where lote = v_lote.id and turno = v_lote.turno and estado = 'pendiente'
    )
  );
end;
$$;

revoke all on all functions in schema kja_retiro from public, anon, authenticated;
revoke all on function public.dash_retiro_semanal(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.dash_retiro_semanal(uuid, uuid, text, jsonb) to service_role;
notify pgrst, 'reload schema';

commit;

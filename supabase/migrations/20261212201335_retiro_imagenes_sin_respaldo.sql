begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
-- KJA-032. Soporte explícito para retiro sin respaldo solicitado por Piero el 11/12/2026.
-- No borra archivos ni modifica asistencia, entregas, adjuntos o revisiones.
-- Aplicar mediante migración solo antes de un lote con acceso autorizado a Storage.

alter table public.asis_archivos_archivados
  add column if not exists retiro_tipo text not null default 'respaldo',
  add column if not exists retiro_lote text,
  alter column sha256 drop not null,
  alter column respaldo_id drop not null,
  alter column respaldado_at drop not null;

do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.asis_archivos_archivados'::regclass and conname='asis_archivo_retiro_tipo_check') then
    alter table public.asis_archivos_archivados add constraint asis_archivo_retiro_tipo_check check (
      (retiro_tipo='respaldo' and sha256 is not null and respaldo_id is not null and respaldado_at is not null)
      or (retiro_tipo='sin_respaldo' and sha256 is null and respaldo_id is null and respaldado_at is null and nullif(btrim(retiro_lote),'') is not null)
    );
  end if;
end $$;

-- Solo una credencial de servicio puede registrar y confirmar el retiro.
-- Confirma los metadatos ausentes después del DELETE real por Storage API.
create or replace function public.asis_archivo_confirmar_retiro_sin_respaldo(p_bucket text,p_paths text[],p_lote text)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  if p_bucket not in ('asis-evidencias','asis-cierre-evidencias') or p_paths is null
     or cardinality(p_paths)<1 or cardinality(p_paths)>250 or nullif(btrim(p_lote),'') is null then
    raise exception 'Lote de retiro inválido';
  end if;
  if exists(select 1 from storage.objects where bucket_id=p_bucket and name=any(p_paths)) then
    raise exception 'Todavía existen imágenes en Storage';
  end if;
  update public.asis_archivos_archivados set retirado_at=coalesce(retirado_at,now())
    where bucket_id=p_bucket and path=any(p_paths) and retiro_lote=p_lote and retiro_tipo='sin_respaldo';
  get diagnostics v_count=row_count;
  if v_count<>cardinality(p_paths) then raise exception 'Falta registrar el retiro de alguna imagen';end if;
  return v_count;
end $$;
revoke all on function public.asis_archivo_confirmar_retiro_sin_respaldo(text,text[],text) from public,anon,authenticated;
grant execute on function public.asis_archivo_confirmar_retiro_sin_respaldo(text,text[],text) to service_role;
notify pgrst,'reload schema';

-- KJA-032. Ejecutar después de retiro_imagenes_sin_respaldo_soporte.sql.
-- Operaciones privadas de servicio. Nunca elimina filas de storage.objects ni de negocio.

alter table public.asis_archivos_archivados add column if not exists referencias_md5 text;

create or replace function public.asis_retiro_referencias_actuales(p_bucket text,p_paths text[])
returns table(path text,huella text,solo_periodo boolean)
language sql stable security definer set search_path=public,pg_temp set timezone='UTC' as $$
  select x.path,md5(string_agg(x.huella,',' order by x.huella)),
    bool_and(coalesce(x.fecha>=date '2026-10-01' and x.fecha<date '2026-12-01',false))
  from (
    select f.path,e.fecha,md5(to_jsonb(f)::text||to_jsonb(e)::text) huella
    from public.asis_entrega_archivos f join public.asis_entregas_diarias e on e.id=f.entrega_id
    where p_bucket='asis-cierre-evidencias' and cardinality(p_paths) between 1 and 250 and f.path=any(p_paths)
    union all
    select r.evidencia_path,r.fecha,md5(to_jsonb(r)::text)
    from public.asis_registros r
    where p_bucket='asis-evidencias' and cardinality(p_paths) between 1 and 250 and r.evidencia_path=any(p_paths)
  ) x group by x.path;
$$;
revoke all on function public.asis_retiro_referencias_actuales(text,text[]) from public,anon,authenticated;
grant execute on function public.asis_retiro_referencias_actuales(text,text[]) to service_role;

create or replace function public.asis_archivo_preparar_retiro_sin_respaldo(p_bucket text,p_objetos jsonb,p_lote text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_paths text[]; v_ready jsonb; v_recover jsonb; v_count integer;
begin
  if p_bucket is null or p_bucket not in ('asis-evidencias','asis-cierre-evidencias')
    or p_lote is null or p_lote !~ '^kja-sin-respaldo-2026-10-11-[a-f0-9]{16}$'
    or jsonb_typeof(p_objetos) is distinct from 'array' then raise exception 'Plan de retiro inválido';end if;
  v_count:=jsonb_array_length(p_objetos);
  if v_count<1 or v_count>250 then raise exception 'Máximo 250 imágenes por lote';end if;
  if not exists(select 1 from storage.buckets b where b.id=p_bucket and not b.public and upper(b.versioning_status::text)='DISABLED') then
    raise exception 'El bucket no es privado o tiene versiones: revisar antes del retiro';
  end if;
  select array_agg(x.name) into v_paths from jsonb_to_recordset(p_objetos) x(name text);
  if cardinality(v_paths)<>(select count(distinct p) from unnest(v_paths) p)
    or exists(select 1 from unnest(v_paths) p where p is null or p='' or p like '/%' or p ~ '(^|/)\.\.(/|$)') then
    raise exception 'Rutas repetidas o inválidas';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_objetos) x(id uuid,bytes bigint,mime text,created_at timestamptz,updated_at timestamptz,referencias_md5 text,etag text)
    where x.id is null or x.bytes is null or x.bytes<=0 or x.bytes>5000000
      or x.mime is null or x.mime not in ('image/jpeg','image/png','image/webp')
      or x.created_at is null or x.created_at>=timestamptz '2026-12-01T05:00:00Z'
      or x.updated_at is null or x.updated_at>=timestamptz '2026-12-01T05:00:00Z'
      or x.referencias_md5 is null or x.referencias_md5 !~ '^[a-f0-9]{32}$'
      or x.etag is null or lower(trim(both '"' from x.etag)) !~ '^[a-f0-9]{32}$') then raise exception 'Metadatos fuera del alcance';end if;

  with input as materialized (
    select * from jsonb_to_recordset(p_objetos) x(id uuid,name text,bytes bigint,mime text,etag text,created_at timestamptz,updated_at timestamptz,referencias_md5 text)
  ), refs as materialized (
    select * from public.asis_retiro_referencias_actuales(p_bucket,v_paths)
  ), eligible as materialized (
    select i.* from input i join storage.objects o on o.bucket_id=p_bucket and o.name=i.name
    join refs r on r.path=i.name and r.huella=i.referencias_md5 and r.solo_periodo
    where o.id=i.id and o.created_at=i.created_at and o.updated_at=i.updated_at
      and (o.metadata->>'size')=i.bytes::text and lower(o.metadata->>'mimetype')=i.mime
      and lower(trim(both '"' from o.metadata->>'eTag'))=lower(trim(both '"' from i.etag))
      and not exists(select 1 from public.asis_archivos_archivados a where a.bucket_id=p_bucket and a.path=i.name
        and not (a.retiro_tipo='sin_respaldo' and a.retiro_lote=p_lote and a.objeto_id=i.id and a.referencias_md5=i.referencias_md5 and a.retirado_at is null))
  ), inserted as (
    insert into public.asis_archivos_archivados(bucket_id,path,objeto_id,bytes,objeto_creado_at,objeto_actualizado_at,
      retiro_tipo,retiro_lote,referencias_md5,sha256,respaldo_id,respaldado_at)
    select p_bucket,name,id,bytes,created_at,updated_at,'sin_respaldo',p_lote,referencias_md5,null,null,null from eligible
    on conflict(bucket_id,path) do nothing returning path,objeto_id,bytes
  ), ready as (
    select path,objeto_id,bytes from inserted
    union
    select a.path,a.objeto_id,a.bytes from eligible i join public.asis_archivos_archivados a
      on a.bucket_id=p_bucket and a.path=i.name and a.objeto_id=i.id and a.retiro_tipo='sin_respaldo'
      and a.retiro_lote=p_lote and a.referencias_md5=i.referencias_md5 and a.retirado_at is null
  )
  select coalesce(jsonb_agg(jsonb_build_object('name',path,'id',objeto_id,'bytes',bytes) order by path),'[]'::jsonb) into v_ready from ready;

  select coalesce(jsonb_agg(jsonb_build_object('name',a.path,'id',a.objeto_id,'bytes',a.bytes,'confirmed',a.retirado_at is not null) order by a.path),'[]'::jsonb) into v_recover
  from jsonb_to_recordset(p_objetos) i(id uuid,name text,referencias_md5 text)
  join public.asis_archivos_archivados a on a.bucket_id=p_bucket and a.path=i.name and a.objeto_id=i.id
    and a.retiro_tipo='sin_respaldo' and a.retiro_lote=p_lote and a.referencias_md5=i.referencias_md5
  join public.asis_retiro_referencias_actuales(p_bucket,v_paths) r on r.path=i.name and r.huella=i.referencias_md5 and r.solo_periodo
  where not exists(select 1 from storage.objects o where o.bucket_id=p_bucket and o.name=a.path);
  return jsonb_build_object('prepared',v_ready,'recovered',v_recover,'skipped',v_count-jsonb_array_length(v_ready)-jsonb_array_length(v_recover));
end $$;
revoke all on function public.asis_archivo_preparar_retiro_sin_respaldo(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.asis_archivo_preparar_retiro_sin_respaldo(text,jsonb,text) to service_role;

create or replace function public.asis_archivo_confirmar_retiro_sin_respaldo(p_bucket text,p_paths text[],p_lote text)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_count integer;
begin
  if p_bucket is null or p_bucket not in ('asis-evidencias','asis-cierre-evidencias') or p_paths is null
     or cardinality(p_paths)<1 or cardinality(p_paths)>250 or p_lote is null
     or p_lote !~ '^kja-sin-respaldo-2026-10-11-[a-f0-9]{16}$'
     or cardinality(p_paths)<>(select count(distinct p) from unnest(p_paths) p) then raise exception 'Lote de retiro inválido';end if;
  if exists(select 1 from storage.objects where bucket_id=p_bucket and name=any(p_paths)) then raise exception 'Todavía existen imágenes en Storage';end if;
  select count(*) into v_count from public.asis_archivos_archivados a
    join public.asis_retiro_referencias_actuales(p_bucket,p_paths) r on r.path=a.path and r.huella=a.referencias_md5 and r.solo_periodo
    where a.bucket_id=p_bucket and a.path=any(p_paths) and a.retiro_lote=p_lote and a.retiro_tipo='sin_respaldo';
  if v_count<>cardinality(p_paths) then raise exception 'Cambiaron las referencias o falta registrar el retiro';end if;
  update public.asis_archivos_archivados set retirado_at=coalesce(retirado_at,now())
    where bucket_id=p_bucket and path=any(p_paths) and retiro_lote=p_lote and retiro_tipo='sin_respaldo';
  return v_count;
end $$;
revoke all on function public.asis_archivo_confirmar_retiro_sin_respaldo(text,text[],text) from public,anon,authenticated;
grant execute on function public.asis_archivo_confirmar_retiro_sin_respaldo(text,text[],text) to service_role;
notify pgrst,'reload schema';

commit;

begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
-- KJA-059. Tolerancia de marcado separada para jornadas presenciales y virtuales.
-- SIN EJECUTAR: la aplica quien administra Supabase mediante el flujo habitual de migraciones.
-- Al aplicarla nada cambia: ambas tolerancias arrancan con la tolerancia general vigente.
-- Prioridad al marcar: excepción por fecha (asis_horarios_puntuales) > modalidad del día > tolerancia general.
-- No modifica marcas ya registradas: P y T se siguen guardando en el momento de marcar.

alter table public.asis_portal_config
  add column if not exists tolerancia_presencial_min integer,
  add column if not exists tolerancia_virtual_min integer;

do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.asis_portal_config'::regclass and conname='asis_portal_config_tolerancia_modalidad_check') then
    alter table public.asis_portal_config add constraint asis_portal_config_tolerancia_modalidad_check check (
      (tolerancia_presencial_min is null or tolerancia_presencial_min between 0 and 120)
      and (tolerancia_virtual_min is null or tolerancia_virtual_min between 0 and 120));
  end if;
end $$;

update public.asis_portal_config
   set tolerancia_presencial_min=coalesce(tolerancia_presencial_min,tolerancia_min,15),
       tolerancia_virtual_min=coalesce(tolerancia_virtual_min,tolerancia_min,15)
 where id=1;

-- asis_ventana y asis_mi_dia ya consultan esta función (dashboard_127): el cambio llega a todos los marcados
-- (dashboard, portal con PIN y horario temporal) sin redefinirlos. La modalidad es la marcada, si ya existe la
-- asistencia, o la del día (horario vigente o elegida en días opcionales).
create or replace function public.asis_tolerancia_entrada(p_colab public.asis_colaboradores,p_fecha date,p_tol integer)
returns integer language sql stable security definer set search_path=public as $$
  select coalesce(
    (select h.tolerancia_min from public.asis_horarios_puntuales h where h.colaborador_id=p_colab.id and h.fecha=p_fecha),
    (select case coalesce(r.modalidad_marcada,public.asis_modalidad_dia(p_colab,p_fecha))
              when 'presencial' then c.tolerancia_presencial_min
              when 'virtual' then c.tolerancia_virtual_min end
       from public.asis_portal_config c
       left join public.asis_registros r on r.colaborador_id=p_colab.id and r.fecha=p_fecha
      where c.id=1),
    p_tol)
$$;
revoke all on function public.asis_tolerancia_entrada(public.asis_colaboradores,date,integer) from public,anon;
grant execute on function public.asis_tolerancia_entrada(public.asis_colaboradores,date,integer) to authenticated;

-- Lectura para Reglas de marcado (solo Dirección, como el guardado de reglas).
create or replace function public.dash_admin_tolerancias()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c public.asis_portal_config;
begin
  if public.asis_rol() is distinct from 'direccion' then return jsonb_build_object('ok',false,'motivo','sin_permiso'); end if;
  select * into c from public.asis_portal_config where id=1;
  if c.id is null then return jsonb_build_object('ok',false,'motivo','sin_configuracion'); end if;
  return jsonb_build_object('ok',true,
    'general',coalesce(c.tolerancia_min,15),
    'presencial',coalesce(c.tolerancia_presencial_min,c.tolerancia_min,15),
    'virtual',coalesce(c.tolerancia_virtual_min,c.tolerancia_min,15),
    'actualizado_at',c.actualizado_at);
end $$;

-- Guardado con la misma validación (0 a 120 min) y auditoría antes/después que el resto de reglas.
create or replace function public.dash_admin_guardar_tolerancias(p_presencial integer,p_virtual integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_antes public.asis_portal_config; v_despues public.asis_portal_config;
begin
  if public.asis_rol() is distinct from 'direccion' or auth.uid() is null then return jsonb_build_object('ok',false,'motivo','sin_permiso'); end if;
  if not public.dash_sesion_vigente() then return jsonb_build_object('ok',false,'motivo','sesion'); end if;
  if p_presencial is null or p_virtual is null or p_presencial not between 0 and 120 or p_virtual not between 0 and 120 then
    return jsonb_build_object('ok',false,'motivo','configuracion');
  end if;
  select * into v_antes from public.asis_portal_config where id=1 for update;
  if v_antes.id is null then return jsonb_build_object('ok',false,'motivo','sin_configuracion'); end if;
  update public.asis_portal_config
     set tolerancia_presencial_min=p_presencial,tolerancia_virtual_min=p_virtual,actualizado_at=now()
   where id=1 returning * into v_despues;
  insert into public.asis_admin_eventos(actor_id,accion,detalle)
  values(auth.uid(),'config_portal',jsonb_build_object('tipo','tolerancia_modalidad',
    'antes',jsonb_build_object('presencial',v_antes.tolerancia_presencial_min,'virtual',v_antes.tolerancia_virtual_min),
    'despues',jsonb_build_object('presencial',v_despues.tolerancia_presencial_min,'virtual',v_despues.tolerancia_virtual_min)));
  return jsonb_build_object('ok',true,'presencial',v_despues.tolerancia_presencial_min,'virtual',v_despues.tolerancia_virtual_min,'actualizado_at',v_despues.actualizado_at);
end $$;
revoke all on function public.dash_admin_tolerancias(),public.dash_admin_guardar_tolerancias(integer,integer) from public,anon;
grant execute on function public.dash_admin_tolerancias(),public.dash_admin_guardar_tolerancias(integer,integer) to authenticated;

-- La entrada registrada por Dirección calculaba la tolerancia por su cuenta (dashboard_127):
-- ahora usa la de la modalidad del permiso. El resto de la función queda igual.
create or replace function public.dash_admin_confirmar_entrada(p_permiso uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_permiso public.asis_entradas_direccion; v_colab public.asis_colaboradores;
  v_reg public.asis_registros; v_estado text; v_ini time; v_fin time; v_tol int; v_resultado jsonb;
begin
  if public.asis_rol() is distinct from 'direccion' or auth.uid() is null then
    return jsonb_build_object('ok',false,'motivo','sin_permiso');
  end if;
  if not public.dash_sesion_vigente() then return jsonb_build_object('ok',false,'motivo','sesion'); end if;
  select * into v_permiso from public.asis_entradas_direccion
    where id=p_permiso and registrado_por=auth.uid() for update;
  if v_permiso.id is null then return jsonb_build_object('ok',false,'motivo','permiso_invalido'); end if;
  perform pg_advisory_xact_lock(v_permiso.colaborador_id);
  select * into v_reg from public.asis_registros where colaborador_id=v_permiso.colaborador_id and fecha=v_permiso.fecha;
  if v_permiso.confirmado_at is not null then
    if v_reg.id=v_permiso.registro_id and v_reg.evidencia_path=v_permiso.ruta then return v_permiso.resultado; end if;
    return jsonb_build_object('ok',false,'motivo','registro_cambiado');
  end if;
  if v_reg.id is not null then return jsonb_build_object('ok',false,'motivo','ya_marcado'); end if;
  if v_permiso.vence_at<now() then return jsonb_build_object('ok',false,'motivo','permiso_vencido'); end if;
  select * into v_colab from public.asis_colaboradores where id=v_permiso.colaborador_id and activo;
  if v_colab.id is null then return jsonb_build_object('ok',false,'motivo','no_existe'); end if;
  if v_colab.contrato_inicio is not null and v_permiso.fecha<v_colab.contrato_inicio then
    return jsonb_build_object('ok',false,'motivo','antes_contrato');
  end if;
  if not public.asis_labora(v_colab,v_permiso.fecha) then return jsonb_build_object('ok',false,'motivo','no_labora'); end if;
  v_ini:=public.asis_hora_entrada(v_colab,v_permiso.fecha);v_fin:=public.asis_hora_salida(v_colab,v_permiso.fecha);
  if v_ini is null or v_fin is null or v_fin<=v_ini then return jsonb_build_object('ok',false,'motivo','horario_incompleto'); end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='asis-evidencias' and o.name=v_permiso.ruta
    and o.created_at>=v_permiso.creado_at
    and o.metadata->>'mimetype'='image/jpeg'
    and (o.metadata->>'size')::numeric between 1 and 2097152) then
    return jsonb_build_object('ok',false,'motivo','evidencia_no_verificada');
  end if;
  select coalesce(case v_permiso.modalidad when 'presencial' then tolerancia_presencial_min when 'virtual' then tolerancia_virtual_min end,tolerancia_min,15)
    into v_tol from public.asis_portal_config where id=1;
  if exists(select 1 from public.asis_horarios_puntuales h where h.colaborador_id=v_colab.id
    and h.fecha=v_permiso.fecha and h.tolerancia_min is not null) then
    v_estado:=case when public.asis_ventana(v_colab,v_permiso.fecha,v_permiso.hora,v_tol) in('antes','presente') then 'P' else 'T' end;
  else
    v_estado:=case when v_permiso.hora<=v_ini+make_interval(mins=>coalesce(v_tol,15)) then 'P' else 'T' end;
  end if;
  insert into public.asis_registros(colaborador_id,fecha,estado,nota,marcado_por,marcado_at,origen,
    horas,vinculo,evidencia_path,evidencia_origen,evidencia_at,modalidad_marcada)
  values(v_colab.id,v_permiso.fecha,v_estado,v_permiso.nota,auth.uid(),
    (v_permiso.fecha+v_permiso.hora) at time zone 'America/Lima','panel',
    public.asis_horas_dia(v_colab,v_permiso.fecha),public.asis_vinc_dia(v_colab,v_permiso.fecha),
    v_permiso.ruta,'archivo',now(),v_permiso.modalidad)
  returning * into v_reg;
  v_resultado:=jsonb_build_object('ok',true,'registro_id',v_reg.id,'estado',v_estado,
    'modalidad',v_permiso.modalidad,'marcado_at',v_reg.marcado_at,'fecha',v_permiso.fecha,'origen','panel');
  update public.asis_entradas_direccion set confirmado_at=now(),registro_id=v_reg.id,resultado=v_resultado where id=v_permiso.id;
  return v_resultado;
exception when unique_violation then return jsonb_build_object('ok',false,'motivo','ya_marcado');
end $$;
revoke all on function public.dash_admin_confirmar_entrada(uuid) from public,anon;
grant execute on function public.dash_admin_confirmar_entrada(uuid) to authenticated;

notify pgrst,'reload schema';
commit;

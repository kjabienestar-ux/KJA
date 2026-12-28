-- KJA-064. Motor de jornadas partidas: instalar antes de publicar la interfaz.
-- No activa colaboradores. Ejecutar el archivo de activacion de Wilson solo
-- cuando el portal actualizado este disponible. No cambia datos historicos.
begin;

create table if not exists public.asis_jornadas_partidas (
  id bigint generated always as identity primary key,
  colaborador_id bigint not null references public.asis_colaboradores(id) on delete cascade,
  dia_semana smallint not null check(dia_semana between 1 and 7),
  desde date not null,
  hasta date,
  entrada_1 time not null,
  salida_1 time not null,
  entrada_2 time not null,
  salida_2 time not null,
  motivo text not null,
  creado_at timestamptz not null default now(),
  creado_por uuid,
  unique(colaborador_id,dia_semana,desde),
  check(hasta is null or hasta>=desde),
  check(entrada_1<salida_1 and salida_1<entrada_2 and entrada_2<salida_2)
);
create table if not exists public.asis_jornadas_partidas_marcas (
  registro_id bigint primary key references public.asis_registros(id) on delete cascade,
  configuracion_id bigint not null references public.asis_jornadas_partidas(id),
  entrada_1_programada timestamptz not null,
  salida_1_programada timestamptz not null,
  entrada_2_programada timestamptz not null,
  salida_2_programada timestamptz not null,
  salida_1_at timestamptz,
  salida_1_por uuid,
  salida_1_dispositivo text,
  entrada_2_at timestamptz,
  entrada_2_por uuid,
  entrada_2_dispositivo text,
  tardanza_2 boolean not null default false,
  check(entrada_2_at is null or (salida_1_at is not null and entrada_2_at>salida_1_at)),
  check(entrada_2_at is null or entrada_2_at>=entrada_2_programada)
);
alter table public.asis_jornadas_partidas enable row level security;
alter table public.asis_jornadas_partidas_marcas enable row level security;
revoke all on public.asis_jornadas_partidas,public.asis_jornadas_partidas_marcas
  from public,anon,authenticated;
revoke all on sequence public.asis_jornadas_partidas_id_seq from public,anon,authenticated;

-- El piloto se limita a turnos virtuales. Un ajuste puntual o un cambio de
-- horario/modalidad tiene precedencia sobre el plan de jornada partida.
create or replace function public.asis_partida_plan(c public.asis_colaboradores,f date)
returns public.asis_jornadas_partidas language sql stable security definer set search_path=public as $$
  select j
  from public.asis_jornadas_partidas j
  where j.colaborador_id=c.id
    and j.dia_semana=extract(isodow from f)::int
    and f>=j.desde and (j.hasta is null or f<=j.hasta)
    and c.activo and (c.contrato_inicio is null or c.contrato_inicio<=f)
    and public.asis_labora(c,f)
    and not exists(select 1 from public.asis_horarios_puntuales h where h.colaborador_id=c.id and h.fecha=f)
    and coalesce((public.asis_jornada_ficha(c,f)).horario_semanal->j.dia_semana::text->>'mod','no_gestiona')='virtual'
    and public.asis_hora_entrada(c,f)=j.entrada_1
    and public.asis_hora_salida(c,f)=j.salida_2
  order by j.desde desc limit 1
$$;
revoke all on function public.asis_partida_plan(public.asis_colaboradores,date) from public,anon,authenticated;

-- Mantener helpers previos como base; fuera de la nueva vigencia no cambia nada.
do $$ begin
  if to_regprocedure('public.asis_horas_dia_base_141(public.asis_colaboradores,date)') is null then
    alter function public.asis_horas_dia(public.asis_colaboradores,date) rename to asis_horas_dia_base_141;
  end if;
  if to_regprocedure('public.asis_ventana_base_141(public.asis_colaboradores,date,time,integer)') is null then
    alter function public.asis_ventana(public.asis_colaboradores,date,time,integer) rename to asis_ventana_base_141;
  end if;
  if to_regprocedure('public.dash_admin_horas_programadas_dia_base_141(public.asis_colaboradores,date)') is null then
    alter function public.dash_admin_horas_programadas_dia(public.asis_colaboradores,date) rename to dash_admin_horas_programadas_dia_base_141;
  end if;
  if to_regprocedure('public.dash_admin_horas_semana_base_141(public.asis_colaboradores,text)') is null then
    alter function public.dash_admin_horas_semana(public.asis_colaboradores,text) rename to dash_admin_horas_semana_base_141;
  end if;
  if to_regprocedure('public.dash_cierre_resumen_colab_base_141(bigint,date)') is null then
    alter function public.dash_cierre_resumen_colab(bigint,date) rename to dash_cierre_resumen_colab_base_141;
  end if;
  if to_regprocedure('public.dash_marcar_salida_base_141(text)') is null then
    alter function public.dash_marcar_salida(text) rename to dash_marcar_salida_base_141;
  end if;
end $$;
revoke all on function public.asis_horas_dia_base_141(public.asis_colaboradores,date),
  public.asis_ventana_base_141(public.asis_colaboradores,date,time,integer),
  public.dash_admin_horas_programadas_dia_base_141(public.asis_colaboradores,date),
  public.dash_admin_horas_semana_base_141(public.asis_colaboradores,text),
  public.dash_cierre_resumen_colab_base_141(bigint,date),public.dash_marcar_salida_base_141(text)
  from public,anon,authenticated;

create or replace function public.asis_horas_dia(p_colab public.asis_colaboradores,p_fecha date)
returns numeric language plpgsql stable security definer set search_path=public as $$
declare j public.asis_jornadas_partidas;
begin
  j:=public.asis_partida_plan(p_colab,p_fecha);
  if j.id is null then return public.asis_horas_dia_base_141(p_colab,p_fecha); end if;
  return extract(epoch from ((j.salida_1-j.entrada_1)+(j.salida_2-j.entrada_2)))/3600.0;
end $$;
create or replace function public.dash_admin_horas_programadas_dia(p_colab public.asis_colaboradores,p_fecha date)
returns numeric language plpgsql stable security definer set search_path=public as $$
declare j public.asis_jornadas_partidas;
begin
  j:=public.asis_partida_plan(p_colab,p_fecha);
  if j.id is null then return public.dash_admin_horas_programadas_dia_base_141(p_colab,p_fecha); end if;
  return public.asis_horas_dia(p_colab,p_fecha);
end $$;
create or replace function public.dash_admin_horas_semana(p_colab public.asis_colaboradores,p_vinculo text default null)
returns numeric language plpgsql stable security definer set search_path=public as $$
declare
  hoy date:=(now() at time zone 'America/Lima')::date;
  c public.asis_colaboradores;
  j public.asis_jornadas_partidas;
  d jsonb;
  total numeric:=public.dash_admin_horas_semana_base_141(p_colab,p_vinculo);
  vinc text;
begin
  c:=public.asis_jornada_ficha(p_colab,hoy);
  for j in select distinct on (dia_semana) * from public.asis_jornadas_partidas
    where colaborador_id=c.id and desde<=hoy and (hasta is null or hasta>=hoy)
    order by dia_semana,desde desc loop
    d:=c.horario_semanal->j.dia_semana::text;
    vinc:=case when c.tipo_vinculo='ambos' then coalesce(nullif(d->>'vinc',''),'practicas')
              when c.tipo_vinculo='voluntariado' then 'voluntariado' else 'practicas' end;
    if d->>'mod'='virtual' and (d->>'ini')::time=j.entrada_1 and (d->>'fin')::time=j.salida_2
       and (p_vinculo is null or p_vinculo=vinc) then
      total:=total-extract(epoch from(j.entrada_2-j.salida_1))/3600.0;
    end if;
  end loop;
  return greatest(0,total);
end $$;
create or replace function public.asis_ventana(p_colab public.asis_colaboradores,p_fecha date,p_hora time,p_tol integer)
returns text language plpgsql stable security definer set search_path=public as $$
declare j public.asis_jornadas_partidas;
begin
  j:=public.asis_partida_plan(p_colab,p_fecha);
  if j.id is not null and public.asis_labora(p_colab,p_fecha) and p_hora>=j.salida_1 then
    return 'cerrada';
  end if;
  return public.asis_ventana_base_141(p_colab,p_fecha,p_hora,p_tol);
end $$;
revoke all on function public.asis_horas_dia(public.asis_colaboradores,date),
  public.asis_ventana(public.asis_colaboradores,date,time,integer),
  public.dash_admin_horas_programadas_dia(public.asis_colaboradores,date),
  public.dash_admin_horas_semana(public.asis_colaboradores,text) from public,anon,authenticated;
grant execute on function public.asis_horas_dia(public.asis_colaboradores,date),
  public.asis_ventana(public.asis_colaboradores,date,time,integer) to authenticated;

-- Defensa comun contra cierres directos, automaticos y administrativos:
-- las horas siempre se calculan desde las cuatro marcas, nunca 07:00-15:00.
create or replace function public.asis_partida_proteger_registro()
returns trigger language plpgsql security definer set search_path=public as $$
declare c public.asis_colaboradores; j public.asis_jornadas_partidas; m public.asis_jornadas_partidas_marcas; h numeric;
begin
  if tg_op='UPDATE' then
    select * into m from public.asis_jornadas_partidas_marcas where registro_id=old.id;
    if m.registro_id is not null and (new.colaborador_id,new.fecha) is distinct from (old.colaborador_id,old.fecha) then
      raise exception 'No se puede trasladar una jornada partida con marcas a otra fecha o persona.';
    end if;
  end if;
  if new.estado not in ('P','T') then return new; end if;
  if m.registro_id is null then
    select * into c from public.asis_colaboradores where id=new.colaborador_id;
    j:=public.asis_partida_plan(c,new.fecha);
    if j.id is null or not public.asis_labora(c,new.fecha) then return new; end if;
    if new.salida_at is not null then raise exception 'Faltan las marcas intermedias de la jornada partida.'; end if;
    new.horas_programadas:=public.asis_horas_dia(c,new.fecha);
    return new;
  end if;
  new.horas_programadas:=extract(epoch from ((m.salida_1_programada-m.entrada_1_programada)+(m.salida_2_programada-m.entrada_2_programada)))/3600.0;
  if new.salida_at is not null then
    if m.salida_1_at is null or m.entrada_2_at is null or new.marcado_at is null
      or not(new.marcado_at<m.salida_1_at and m.salida_1_at<m.entrada_2_at and m.entrada_2_at<=new.salida_at) then
      raise exception 'Faltan marcas intermedias o su orden es invalido.';
    end if;
    -- Nunca acreditar el descanso programado, incluso si la salida 1 se registra tarde.
    h:=round((greatest(0,extract(epoch from(least(m.salida_1_at,m.salida_1_programada)-greatest(new.marcado_at,m.entrada_1_programada))))
            +greatest(0,extract(epoch from(new.salida_at-greatest(m.entrada_2_at,m.entrada_2_programada)))))/3600.0,2);
    new.horas_efectivas:=h;new.horas:=h;
  end if;
  return new;
end $$;
create or replace function public.asis_partida_congelar_plan()
returns trigger language plpgsql security definer set search_path=public as $$
declare c public.asis_colaboradores; j public.asis_jornadas_partidas;
begin
  if new.estado not in ('P','T') or new.marcado_at is null or new.salida_at is not null then return new; end if;
  if exists(select 1 from public.asis_jornadas_partidas_marcas where registro_id=new.id) then return new; end if;
  select * into c from public.asis_colaboradores where id=new.colaborador_id;
  j:=public.asis_partida_plan(c,new.fecha);
  if j.id is null or not public.asis_labora(c,new.fecha) then return new; end if;
  insert into public.asis_jornadas_partidas_marcas(registro_id,configuracion_id,entrada_1_programada,salida_1_programada,entrada_2_programada,salida_2_programada)
  values(new.id,j.id,(new.fecha+j.entrada_1) at time zone 'America/Lima',(new.fecha+j.salida_1) at time zone 'America/Lima',
    (new.fecha+j.entrada_2) at time zone 'America/Lima',(new.fecha+j.salida_2) at time zone 'America/Lima')
  on conflict(registro_id) do nothing;
  return new;
end $$;
revoke all on function public.asis_partida_proteger_registro(),public.asis_partida_congelar_plan() from public,anon,authenticated;
drop trigger if exists zz_asis_partida_proteger on public.asis_registros;
create trigger zz_asis_partida_proteger before insert or update on public.asis_registros for each row execute function public.asis_partida_proteger_registro();
drop trigger if exists zz_asis_partida_congelar on public.asis_registros;
create trigger zz_asis_partida_congelar after insert or update on public.asis_registros for each row execute function public.asis_partida_congelar_plan();

-- Datos del tramo para las vistas autorizadas por el resumen de cierre existente.
create or replace function public.asis_partida_datos(p_colab bigint,p_fecha date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c public.asis_colaboradores; r public.asis_registros; j public.asis_jornadas_partidas; m public.asis_jornadas_partidas_marcas;
  cfg public.asis_cierre_config; a timestamptz; b timestamptz; paso text; pendientes integer:=2;
  actual timestamptz:=now(); disponible boolean:=false;
begin
  select * into c from public.asis_colaboradores where id=p_colab;
  if c.id is null then return null; end if;
  select * into r from public.asis_registros where colaborador_id=p_colab and fecha=p_fecha;
  if r.id is not null then select * into m from public.asis_jornadas_partidas_marcas where registro_id=r.id; end if;
  if m.registro_id is null then
    j:=public.asis_partida_plan(c,p_fecha);
    if j.id is null or not public.asis_labora(c,p_fecha) then return null; end if;
    m.entrada_1_programada:=(p_fecha+j.entrada_1) at time zone 'America/Lima';
    m.salida_1_programada:=(p_fecha+j.salida_1) at time zone 'America/Lima';
    m.entrada_2_programada:=(p_fecha+j.entrada_2) at time zone 'America/Lima';
    m.salida_2_programada:=(p_fecha+j.salida_2) at time zone 'America/Lima';
  end if;
  select * into cfg from public.asis_cierre_config where id=1;
  if r.marcado_at is null then paso:='entrada_1';
  elsif r.salida_at is not null then paso:='completa';pendientes:=0;
  elsif m.salida_1_at is null then
    paso:='salida_1';
    a:=m.salida_1_programada-make_interval(mins=>coalesce(cfg.salida_anticipacion_min,15));
    b:=least(m.salida_1_programada+make_interval(mins=>coalesce(cfg.salida_gracia_min,120)),m.entrada_2_programada-interval '1 second');
  elsif m.entrada_2_at is null then
    paso:='entrada_2';pendientes:=1;a:=m.entrada_2_programada;b:=m.salida_2_programada-interval '1 second';
  else paso:='salida_2';pendientes:=0; end if;
  disponible:=coalesce(a is not null and actual between a and b,false)
    and r.estado in ('P','T') and m.registro_id is not null
    and (p_fecha=(actual at time zone 'America/Lima')::date)
    and coalesce(cfg.habilitado,false) and p_fecha>=cfg.obligatorio_desde
    and public.asis_labora(c,p_fecha) and public.asis_modalidad_dia(c,p_fecha)='virtual';
  return jsonb_build_object('entrada_1',m.entrada_1_programada,'salida_1',m.salida_1_programada,
    'entrada_2',m.entrada_2_programada,'salida_2',m.salida_2_programada,
    'entrada_1_at',r.marcado_at,'salida_1_at',m.salida_1_at,'entrada_2_at',m.entrada_2_at,'salida_2_at',r.salida_at,
    'paso',paso,'disponible',coalesce(disponible,false),'desde',a,'hasta',b,'pendientes',pendientes,
    'vencido',coalesce(b is not null and actual>b,false),'tardanza_2',coalesce(m.tardanza_2,false),
    'horas_programadas',extract(epoch from ((m.salida_1_programada-m.entrada_1_programada)+(m.salida_2_programada-m.entrada_2_programada)))/3600.0);
end $$;
revoke all on function public.asis_partida_datos(bigint,date) from public,anon,authenticated;

create or replace function public.dash_cierre_resumen_colab(p_colaborador bigint,p_fecha date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare d jsonb; j jsonb; n int;
begin
  d:=public.dash_cierre_resumen_colab_base_141(p_colaborador,p_fecha);
  if not coalesce((d->>'ok')::boolean,false) or not coalesce((d->>'aplica_jornada')::boolean,false)
     or d->>'estado'='justificado' then return d; end if;
  j:=public.asis_partida_datos(p_colaborador,p_fecha);
  if j is null then return d; end if;
  d:=d||jsonb_build_object('jornada_partida',j,'horas_programadas',j->'horas_programadas');
  n:=coalesce((j->>'pendientes')::integer,0);
  if n>0 then
    d:=d||jsonb_build_object('puede_marcar_salida',false,
      'pendientes',coalesce((d->>'pendientes')::int,0)+n,
      'pendientes_salida',coalesce((d->>'pendientes_salida')::int,0)+n,
      'pendientes_jornada',coalesce((d->>'pendientes_jornada')::int,0)+n);
    if d->>'estado'='lista_para_salir' then d:=jsonb_set(d,'{estado}','"en_curso"'); end if;
  end if;
  return d;
end $$;
revoke all on function public.dash_cierre_resumen_colab(bigint,date) from public,anon,authenticated;

-- Solo el colaborador autenticado puede marcar la pausa/reingreso del dia.
-- No recibe fecha, identificador de colaborador ni hora desde el navegador.
create or replace function public.dash_marcar_intermedio(p_paso text,p_dispositivo text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  id_colab bigint:=public.dash_colab(); actual timestamptz:=now(); f date:=(now() at time zone 'America/Lima')::date;
  c public.asis_colaboradores; r public.asis_registros; m public.asis_jornadas_partidas_marcas;
  d jsonb; tol integer; tarde boolean;
begin
  if auth.uid() is null or id_colab is null or not public.dash_sesion_vigente() then
    return jsonb_build_object('ok',false,'motivo','sesion');
  end if;
  if p_paso not in ('salida_1','entrada_2') or p_paso is null then return jsonb_build_object('ok',false,'motivo','paso_invalido'); end if;
  select * into c from public.asis_colaboradores where id=id_colab and activo;
  if c.id is null then return jsonb_build_object('ok',false,'motivo','sin_jornada_partida'); end if;
  select * into r from public.asis_registros where colaborador_id=id_colab and fecha=f for update;
  if r.id is null or r.estado not in ('P','T') or r.marcado_at is null or r.salida_at is not null then return jsonb_build_object('ok',false,'motivo','sin_entrada_abierta'); end if;
  select * into m from public.asis_jornadas_partidas_marcas where registro_id=r.id for update;
  if m.registro_id is null then return jsonb_build_object('ok',false,'motivo','sin_jornada_partida'); end if;
  d:=public.asis_partida_datos(id_colab,f);
  if d->>'paso' is distinct from p_paso or not coalesce((d->>'disponible')::boolean,false) then
    return jsonb_build_object('ok',false,'motivo','fuera_ventana_o_orden','jornada_partida',d);
  end if;
  if p_paso='salida_1' then
    if actual<=r.marcado_at then return jsonb_build_object('ok',false,'motivo','orden_invalido'); end if;
    update public.asis_jornadas_partidas_marcas set salida_1_at=actual,salida_1_por=auth.uid(),salida_1_dispositivo=left(p_dispositivo,120)
      where registro_id=r.id and salida_1_at is null;
  else
    if actual<=m.salida_1_at then return jsonb_build_object('ok',false,'motivo','orden_invalido'); end if;
    select coalesce(tolerancia_min,15) into tol from public.asis_portal_config where id=1;
    tol:=public.asis_tolerancia_entrada(c,f,coalesce(tol,15));
    tarde:=date_trunc('minute',actual)>m.entrada_2_programada+make_interval(mins=>tol);
    update public.asis_jornadas_partidas_marcas set entrada_2_at=actual,entrada_2_por=auth.uid(),
      entrada_2_dispositivo=left(p_dispositivo,120),tardanza_2=tarde where registro_id=r.id and entrada_2_at is null;
    if tarde and r.estado='P' then update public.asis_registros set estado='T' where id=r.id; end if;
  end if;
  return jsonb_build_object('ok',true,'paso',p_paso,'marcado_at',actual,'resumen',public.dash_cierre_resumen_colab(id_colab,f));
end $$;
revoke all on function public.dash_marcar_intermedio(text,text) from public,anon,authenticated;
grant execute on function public.dash_marcar_intermedio(text,text) to authenticated;

-- El cierre original sigue exigiendo foto de salida/RPE y otras obligaciones.
-- Se intercepta antes de que intente cerrar automaticamente sin ambos tramos.
create or replace function public.dash_marcar_salida(p_dispositivo text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare id_colab bigint:=public.dash_colab(); f date; r public.asis_registros; d jsonb; j jsonb;
begin
  if id_colab is null or auth.uid() is null or not public.dash_sesion_vigente() then
    return public.dash_marcar_salida_base_141(p_dispositivo);
  end if;
  f:=public.asis_cierre_fecha_activa(id_colab);
  select * into r from public.asis_registros where colaborador_id=id_colab and fecha=f for update;
  if r.id is not null and r.estado in ('P','T') and r.salida_at is null then
    j:=public.asis_partida_datos(id_colab,f);
    if j is not null and coalesce((j->>'pendientes')::int,0)>0 then
      return jsonb_build_object('ok',false,'motivo','tramos_pendientes','jornada_partida',j);
    end if;
  end if;
  d:=public.dash_marcar_salida_base_141(p_dispositivo);
  if j is not null and coalesce((d->>'ok')::boolean,false) then
    select * into r from public.asis_registros where id=r.id;
    d:=d||jsonb_build_object('horas_efectivas',r.horas_efectivas,'resumen',public.dash_cierre_resumen_colab(id_colab,f));
  end if;
  return d;
end $$;
revoke all on function public.dash_marcar_salida(text) from public,anon,authenticated;
grant execute on function public.dash_marcar_salida(text) to authenticated;

notify pgrst,'reload schema';
commit;

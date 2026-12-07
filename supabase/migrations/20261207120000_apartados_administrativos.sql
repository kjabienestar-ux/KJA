begin;
alter table kja_admin.estados add column apartados text[]
 check (apartados <@ array['gestion','marketing','reclutamiento','zoom','cert-cuentas']::text[]
        and array_position(apartados,null) is null);

-- NULL conserva la política anterior. Los titulares siempre conservan la gestión de cuentas.
create function kja_admin.apartados(persona uuid) returns text[] language sql stable security definer set search_path='' as $$
 select e.apartados from kja_admin.estados e where e.id=persona
 and not exists(select 1 from kja_admin.puestos where cuenta=persona);
$$;
create function kja_admin.permite(apartado text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(apartado=any(kja_admin.apartados(auth.uid())),true);
$$;
create function kja_admin.panel() returns boolean language sql stable security definer set search_path='' as $$
 select kja_admin.activa(auth.uid()) and kja_admin.sesion(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid);
$$;
create or replace function public.asis_es_miembro() returns boolean language sql stable security definer set search_path='' as $$
 select kja_admin.panel() and kja_admin.permite('gestion');
$$;
create function kja_admin.direccion(apartado text, sistemas boolean) returns boolean language sql stable security definer set search_path='' as $$
 select kja_admin.panel() and kja_admin.permite(apartado) and exists(
 select 1 from public.asis_perfiles where id=auth.uid() and rol='direccion' and (not sistemas or nivel='sistemas'));
$$;
create or replace function public.dash_gestiona_certificados() returns boolean language sql stable security definer set search_path='' as $$
 select kja_admin.direccion('cert-cuentas',true);
$$;
create or replace function public.dash_zoom_gestiona() returns boolean language sql stable security definer set search_path='' as $$
 select kja_admin.direccion('zoom',true) and exists(select 1 from public.asis_perfiles p where p.id=auth.uid()
 and (p.colaborador_id is null or exists(select 1 from public.asis_colaboradores c where c.id=p.colaborador_id and c.activo)));
$$;
create or replace function public.rec_es_admin() returns boolean language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.asis_perfiles where id=auth.uid() and acceso_panel)
 then kja_admin.direccion('reclutamiento',false)
 else exists(select 1 from public.perfiles where id=auth.uid() and rol='admin' and activo) end;
$$;
create or replace function public.dash_arranque() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare inicio jsonb:=public.dash_inicio(); acceso jsonb;
begin
 if (inicio->>'ok')::boolean then
 select jsonb_build_object('acceso_panel',kja_admin.panel(),'rol',case when kja_admin.panel() then p.rol else 'visor' end,
 'superadmin',public.dash_es_superadmin(),'apartados',kja_admin.apartados(p.id),'sistemas_panel',kja_admin.panel() and p.nivel='sistemas')
 into acceso from public.asis_perfiles p where p.id=auth.uid();
 end if;
 return jsonb_build_object('inicio',inicio,'acceso',acceso);
end;$$;

alter function public.dash_admin_cuentas() set schema kja_admin;
create function public.dash_admin_cuentas() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_set(d,'{cuentas}',coalesce((select jsonb_agg(c || jsonb_build_object('apartados',kja_admin.apartados((c->>'id')::uuid),
 'sistemas',p.nivel='sistemas') order by ord) from jsonb_array_elements(d->'cuentas') with ordinality x(c,ord)
 join public.asis_perfiles p on p.id=(c->>'id')::uuid),'[]')) from kja_admin.dash_admin_cuentas() d;
$$;
revoke all on function public.dash_admin_cuentas() from public,anon;
grant execute on function public.dash_admin_cuentas() to authenticated;

-- La operación previa ya serializa por configuración y audita al actor y la sesión.
create function public.dash_admin_cuenta_apartados(p_actor uuid,p_sesion uuid,p_accion text,p_datos jsonb,p_operacion uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare persona uuid:=(p_datos->>'id')::uuid; anterior text[]; seleccion text[]; resultado jsonb;
begin
 perform 1 from kja_admin.config where id for update;
 if p_accion not in ('crear','editar') or jsonb_typeof(p_datos->'apartados') is distinct from 'array' then raise exception 'Selección no válida.';end if;
 select array(select distinct jsonb_array_elements_text(p_datos->'apartados') order by 1) into seleccion;
 if exists(select 1 from kja_admin.puestos where cuenta=persona) then raise exception 'El titular conserva sus apartados.';end if;
 anterior:=kja_admin.apartados(persona);
 resultado:=public.dash_admin_cuenta_operar(p_actor,p_sesion,p_accion,p_datos,p_operacion);
 if coalesce((resultado->>'repetida')::boolean,false) then return resultado;end if;
 update kja_admin.estados set apartados=seleccion where id=persona;
 update kja_admin.operaciones set antes=coalesce(antes,'{}')||jsonb_build_object('apartados',anterior),
 despues=despues||jsonb_build_object('apartados',seleccion) where id=p_operacion;
 return resultado;
end;$$;
revoke all on function public.dash_admin_cuenta_apartados(uuid,uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.dash_admin_cuenta_apartados(uuid,uuid,text,jsonb,uuid) to service_role;
create or replace function public.marketing_gestion_accesos() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not (case when kja_admin.apartados(auth.uid()) is null then coalesce(public.dash_nivel()='sistemas',false) else kja_admin.direccion('marketing',true) end) then raise exception 'Sin permiso para gestionar Marketing.' using errcode='42501';end if;
 return kja_admin.marketing_gestion_accesos();
end;$$;
create or replace function public.marketing_guardar_accesos(p_area bigint,p_colaboradores bigint[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if not (case when kja_admin.apartados(auth.uid()) is null then coalesce(public.dash_nivel()='sistemas',false) else kja_admin.direccion('marketing',true) end) then raise exception 'Sin permiso para gestionar Marketing.' using errcode='42501';end if;
 perform kja_admin.marketing_guardar_accesos(p_area,p_colaboradores);
end;$$;
create or replace function public.marketing_permiso() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'editar',coalesce(not p.acceso_panel or kja_admin.apartados(p.id) is null or p.rol<>'visor',false),
  'administrar',coalesce(p.nivel='sistemas' and (kja_admin.apartados(p.id) is null or p.rol='direccion'),false),
  'acceso',coalesce((p.acceso_panel and kja_admin.apartados(p.id) is not null) or p.nivel='sistemas' or exists(select 1 from public.marketing_accesos a where a.usuario_id=p.id)
   or exists(select 1 from public.marketing_colaboradores_acceso a join public.asis_colaboradores c on c.id=a.colaborador_id
    join public.asis_areas ar on ar.id=c.area_id where c.id=p.colaborador_id and c.activo and ar.activo and a.area_id=c.area_id),false),
  'publicar',coalesce((kja_admin.apartados(p.id) is null or p.rol<>'visor') and (p.nivel='sistemas' or exists(select 1 from public.marketing_accesos a where a.usuario_id=p.id and a.puede_publicar)),false)
 ) from (select 1) base left join public.asis_perfiles p on p.id=auth.uid() and p.activo
  and public.dash_sesion_vigente() and (not p.acceso_panel or (kja_admin.panel() and kja_admin.permite('marketing')));
$$;
notify pgrst,'reload schema';
commit;

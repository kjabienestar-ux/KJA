import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const migration = fs.readFileSync('supabase/migrations/20261215120000_tolerancia_por_modalidad_kja059.sql', 'utf8');
const actor = '00000000-0000-0000-0000-000000000001';
// Esquema mínimo con lo que usan las funciones de la migración (KJA-059).
async function fixture() {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;
  create schema auth;create schema storage;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create table storage.objects(bucket_id text,name text,created_at timestamptz,metadata jsonb);
  create table public.asis_colaboradores(id bigint primary key,activo boolean default true,contrato_inicio date,horario_semanal jsonb default '{}');
  create table public.asis_portal_config(id int primary key,tolerancia_min integer,activo boolean default true,actualizado_at timestamptz);
  create table public.asis_horarios_puntuales(colaborador_id bigint,fecha date,hora_inicio time,hora_fin time,tolerancia_min integer);
  create table public.asis_registros(id bigserial primary key,colaborador_id bigint,fecha date,estado text,nota text,marcado_por uuid,marcado_at timestamptz,origen text,horas numeric,vinculo text,evidencia_path text,evidencia_origen text,evidencia_at timestamptz,modalidad_marcada text,unique(colaborador_id,fecha));
  create table public.asis_entradas_direccion(id uuid primary key,colaborador_id bigint,fecha date,hora time,nota text,ruta text,modalidad text,registrado_por uuid,creado_at timestamptz,vence_at timestamptz,confirmado_at timestamptz,registro_id bigint,resultado jsonb);
  create table public.asis_admin_eventos(id bigserial primary key,actor_id uuid,accion text check (accion in ('config_portal','config_oficina')),detalle jsonb);
  create function public.asis_rol() returns text language sql stable as $$select coalesce(nullif(current_setting('test.rol',true),''),'direccion')$$;
  create function public.dash_sesion_vigente() returns boolean language sql stable as $$select true$$;
  -- Igual que asis_modalidad_dia: modalidad del horario; sin modalidad, virtual.
  create function public.asis_modalidad_dia(p_colab public.asis_colaboradores,p_fecha date) returns text language sql stable as $$
    select coalesce(nullif(p_colab.horario_semanal->extract(isodow from p_fecha)::text->>'mod',''),'virtual')$$;
  insert into asis_portal_config(id,tolerancia_min) values(1,15);
  insert into asis_colaboradores(id,horario_semanal) values(1,'{"1":{"mod":"presencial"},"2":{"mod":"virtual"},"3":{"mod":"presencial"}}');`);
  await db.exec(migration);
  await db.exec(`select set_config('test.uid','${actor}',false)`);
  return db;
}
const tolerance = async (db, fecha) => (await db.query(`select public.asis_tolerancia_entrada(c,$1::date,15) as t from asis_colaboradores c where id=1`, [fecha])).rows[0].t;
const call = async (db, sql, params = []) => (await db.query(sql, params)).rows[0].r;

test('al instalar, ambas modalidades arrancan con la tolerancia general: nada cambia', async () => {
  const db = await fixture();
  const cfg = (await db.query('select tolerancia_presencial_min p,tolerancia_virtual_min v from asis_portal_config where id=1')).rows[0];
  assert.deepEqual({...cfg}, {p:15, v:15});
  assert.equal(await tolerance(db, '2026-12-14'), 15);
  const read = await call(db, 'select public.dash_admin_tolerancias() r');
  assert.equal(read.ok, true);assert.equal(read.presencial, 15);assert.equal(read.virtual, 15);assert.equal(read.general, 15);
});

test('la tolerancia sale de la modalidad del día; la excepción por fecha y la modalidad marcada mandan', async () => {
  const db = await fixture();
  const saved = await call(db, 'select public.dash_admin_guardar_tolerancias(5,20) r');
  assert.equal(saved.ok, true);
  assert.equal(await tolerance(db, '2026-12-14'), 5, 'lunes presencial');
  assert.equal(await tolerance(db, '2026-12-15'), 20, 'martes virtual');
  assert.equal(await tolerance(db, '2026-12-18'), 20, 'viernes sin modalidad: virtual');
  await db.exec(`insert into asis_horarios_puntuales(colaborador_id,fecha,tolerancia_min) values(1,'2026-12-14',30)`);
  assert.equal(await tolerance(db, '2026-12-14'), 30, 'la excepción por fecha sigue teniendo prioridad');
  await db.exec(`insert into asis_registros(colaborador_id,fecha,estado,modalidad_marcada) values(1,'2026-12-16','P','virtual')`);
  assert.equal(await tolerance(db, '2026-12-16'), 20, 'miércoles presencial, pero marcó virtual');
  await db.exec('update asis_portal_config set tolerancia_presencial_min=null,tolerancia_virtual_min=null where id=1');
  assert.equal(await tolerance(db, '2026-12-15'), 15, 'sin valor por modalidad usa la general recibida');
});

test('guardar valida el rango, exige Dirección y deja auditoría antes y después', async () => {
  const db = await fixture();
  assert.equal((await call(db, 'select public.dash_admin_guardar_tolerancias(121,10) r')).motivo, 'configuracion');
  assert.equal((await call(db, 'select public.dash_admin_guardar_tolerancias(null,10) r')).motivo, 'configuracion');
  await db.exec(`select set_config('test.rol','lider',false)`);
  assert.equal((await call(db, 'select public.dash_admin_guardar_tolerancias(5,10) r')).motivo, 'sin_permiso');
  assert.equal((await call(db, 'select public.dash_admin_tolerancias() r')).motivo, 'sin_permiso');
  await db.exec(`select set_config('test.rol','direccion',false)`);
  assert.equal((await call(db, 'select public.dash_admin_guardar_tolerancias(8,25) r')).ok, true);
  const events = (await db.query('select actor_id,accion,detalle from asis_admin_eventos')).rows;
  assert.equal(events.length, 1);
  assert.equal(events[0].actor_id, actor);assert.equal(events[0].accion, 'config_portal');
  assert.deepEqual(events[0].detalle, {tipo:'tolerancia_modalidad', antes:{presencial:15, virtual:15}, despues:{presencial:8, virtual:25}});
  await assert.rejects(db.exec('update asis_portal_config set tolerancia_virtual_min=121 where id=1'), /tolerancia_modalidad_check/);
});

test('la entrada registrada por Dirección usa la tolerancia de la modalidad del permiso', () => {
  const body = migration.slice(migration.indexOf('function public.dash_admin_confirmar_entrada'));
  assert.match(body, /case v_permiso\.modalidad when 'presencial' then tolerancia_presencial_min when 'virtual' then tolerancia_virtual_min end,tolerancia_min,15/);
  assert.ok(!/select coalesce\(tolerancia_min,15\) into v_tol/.test(body), 'ya no lee solo la tolerancia general');
  assert.ok(migration.trimStart().startsWith('begin;') && migration.trimEnd().endsWith('commit;'), 'todo en una transacción');
});

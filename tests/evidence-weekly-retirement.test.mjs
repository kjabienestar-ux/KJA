import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { JSDOM } from 'jsdom';
import { createHandler } from '../supabase/functions/retiro-evidencias/handler.mjs';

const actor = '00000000-0000-4000-8000-000000000001';
const session = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const migration = 'supabase/migrations/20261218170000_retiro_semanal_evidencias.sql';
const old = '2026/12/13/1/a.pdf';
const current = '2026/12/14/1/b.jpg';
const shared = '2026/12/13/1/c.jpg';
const newWeek = '2026/12/20/1/d.jpg';

async function fixture(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema kja_admin; create schema storage;
    create function kja_admin.autorizado(uuid,uuid) returns boolean language sql
      as $$ select $1 = '${actor}' and $2 = '${session}' $$;
    create function auth.uid() returns uuid language sql as $$select '${actor}'::uuid$$;
    create function asis_es_miembro() returns boolean language sql as $$select true$$;
    create function dash_sesion_vigente() returns boolean language sql as $$select true$$;
    create function puede_ver_colab(bigint) returns boolean language sql as $$select true$$;
    create function asis_rol() returns text language sql as $$select 'direccion'::text$$;
    create function dash_colab() returns bigint language sql as $$select 1::bigint$$;
    create function dash_nivel() returns text language sql as $$select 'colaborador'::text$$;
    create table storage.buckets(id text, public boolean, versioning_status text);
    insert into storage.buckets values ('asis-cierre-evidencias', false, 'DISABLED'), ('asis-evidencias', false, 'DISABLED');
    create table storage.objects(
      id uuid default gen_random_uuid(), bucket_id text, name text, metadata jsonb,
      created_at timestamptz default now(), updated_at timestamptz default now()
    );
    create table asis_registros(id int, fecha date, evidencia_path text, estado text);
    create table asis_entregas_diarias(id int, fecha date, revision_estado text);
    create table asis_entrega_archivos(id int, entrega_id int, path text);
    insert into asis_entregas_diarias values (1,'2026-12-13','observada'), (2,'2026-12-14','pendiente'), (3,'2026-12-20','aprobada');
    insert into asis_entrega_archivos values
      (1,1,'${old}'), (2,2,'${current}'), (3,1,'${shared}'), (4,2,'${shared}'), (5,3,'${newWeek}');
    insert into storage.objects(bucket_id,name,metadata)
      select 'asis-cierre-evidencias', path, '{"size":40000}' from asis_entrega_archivos group by path;
    insert into asis_registros values
      (1,'2026-12-01','2026/12/1/e.jpg','P'), (2,'2026-11-30','2026/11/1/f.jpg','P');
    insert into storage.objects(bucket_id,name,metadata)
      select 'asis-evidencias', evidencia_path, '{"size":50000}' from asis_registros;
  `);
  for (const file of ['supabase/dashboard_133_archivo_evidencias.sql',
    'supabase/migrations/20261212201335_retiro_imagenes_sin_respaldo.sql']) {
    await db.exec(readFileSync(file, 'utf8'));
  }
  // Sustituye solo el reloj en la base ficticia para reproducir cambios de día.
  await db.exec(readFileSync(migration, 'utf8')
    .replaceAll('clock_timestamp()', "current_setting('test.clock')::timestamptz"));
  const clock = async value => db.query("select set_config('test.clock',$1,false)", [value]);
  await clock('2026-12-18T05:00:00Z');
  const call = async (action, data = {}, user = actor) => (await db.query(
    'select dash_retiro_semanal($1,$2,$3,$4) result', [user, session, action, JSON.stringify(data)]
  )).rows[0].result;
  return { db, clock, call };
}

test('el corte usa Lima, protege la semana vigente y acumula semanas sin confirmar', async t => {
  const { call, clock, db } = await fixture(t);
  await clock('2026-12-18T04:59:59Z');
  assert.equal((await call('status')).open, false);
  await assert.rejects(call('preview'), /viernes a domingo/);
  assert.equal((await call('settings', { enabled: true })).enabled, true);
  await assert.rejects(call('status', {}, other), /permiso/);
  await clock('2026-12-18T05:00:00Z');
  const { from, to, count, bytes } = await call('preview');
  assert.deepEqual({ from, to, count, bytes }, { from: '2026-12-01', to: '2026-12-13', count: 2, bytes: 90000 });
  await clock('2026-12-21T04:59:59Z');
  assert.equal((await call('status')).available, true);
  await clock('2026-12-21T05:00:00Z');
  assert.equal((await call('status')).available, false);
  await clock('2026-12-25T05:00:00Z');
  const accumulated = await call('preview');
  assert.equal(accumulated.from, '2026-12-01');
  assert.equal(accumulated.to, '2026-12-20');
  assert.equal(accumulated.count, 5);
  for (const role of ['anon', 'authenticated']) {
    const result = await db.query("select has_function_privilege($1,'dash_retiro_semanal(uuid,uuid,text,jsonb)','execute') allowed", [role]);
    assert.equal(result.rows[0].allowed, false);
  }
});

test('confirma por Storage, conserva las revisiones y avanza desde el corte completado', async t => {
  const { call, db, clock } = await fixture(t);
  const preview = await call('preview');
  await assert.rejects(call('start', { token: preview.token }), /Vuelve a abrir/);
  const job = await call('start', { token: preview.token, confirmation: 'ELIMINAR' });
  await assert.rejects(call('start', { token: preview.token, confirmation: 'ELIMINAR' }), /Ya hay un retiro/);
  const first = await call('claim', { id: job.id });
  assert.deepEqual(first.paths, [old]);
  assert.equal((await call('claim', { id: job.id })).busy, true);
  assert.equal((await call('ack', { id: job.id, claim: first.claim })).incomplete, true);
  const retry = await call('claim', { id: job.id });
  // Solo en la base ficticia, reproduce el efecto del DELETE de Storage.
  await db.query('delete from storage.objects where name = any($1)', [retry.paths]);
  await clock('2026-12-18T05:01:01Z');
  // Simula pérdida de la respuesta y toma de un turno nuevo tras expirar.
  const second = await call('claim', { id: job.id });
  assert.equal(second.retired, 1);
  assert.deepEqual(second.paths, ['2026/12/1/e.jpg']);
  await db.query('delete from storage.objects where name = any($1)', [second.paths]);
  const completed = await call('ack', { id: job.id, claim: second.claim });
  assert.equal(completed.advanced, true);
  assert.equal(completed.freed, 90000);
  assert.equal((await call('status')).available, false);
  assert.equal((await call('status')).from, '2026-12-14');
  const audit = await db.query("select dash_archivo_archivado('asis-cierre-evidencias',$1) status", [old]);
  assert.equal(audit.rows[0].status.archivado, true);
  assert.equal((await db.query('select revision_estado from asis_entregas_diarias where id=1')).rows[0].revision_estado, 'observada');
  assert.equal((await db.query('select count(*)::int count from storage.objects')).rows[0].count, 4);
});

test('rechaza una vista previa vencida y omite objetos o referencias que cambian durante el retiro', async t => {
  const { call, db } = await fixture(t);
  const preview = await call('preview');
  await db.query("update storage.objects set metadata = '{\"size\":50001}' where name=$1", [old]);
  await assert.rejects(call('start', { token: preview.token, confirmation: 'ELIMINAR' }), /El lote cambió/);
  const fresh = await call('preview');
  const job = await call('start', { token: fresh.token, confirmation: 'ELIMINAR' });
  await db.query('insert into asis_entrega_archivos values (6,2,$1)', [old]);
  await db.exec("update storage.buckets set versioning_status='ENABLED'");
  await assert.rejects(call('claim', { id: job.id }), /versiones desactivadas/);
  await db.exec("update storage.buckets set versioning_status='DISABLED'");
  assert.equal((await call('claim', { id: job.id })).skipped, 1);
  const claim = await call('claim', { id: job.id });
  await db.query('delete from storage.objects where name = any($1)', [claim.paths]);
  assert.equal((await call('ack', { id: job.id, claim: claim.claim })).advanced, false);
  assert.equal((await call('status')).from, '2026-12-01');
  assert.equal((await db.query('select count(*)::int count from storage.objects where name=$1', [old])).rows[0].count, 1);
});

test('la función envía a Storage solo las rutas reservadas por SQL y confirma solo tras éxito', async () => {
  const operations = [];
  const payload = Buffer.from(JSON.stringify({ session_id: session })).toString('base64url');
  let status = 503;
  let deny = false;
  const handler = createHandler({
    env: key => ({ SUPABASE_URL: 'https://test.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'admin' })[key],
    createClient: (_url, key) => key === 'anon' ? { auth: { getUser: async () => ({ data: { user: { id: actor } } }) } } : {
      rpc: async (_name, args) => {
        operations.push(args.p_accion);
        if (deny) return { error: { code: '42501', message: 'Sin permiso.' } };
        return { data: args.p_accion === 'claim'
          ? { id: other, paths: [old], bucket: 'asis-cierre-evidencias', claim: actor }
          : { done: true } };
      },
      storage: { from: bucket => ({ remove: async paths => {
        assert.equal(bucket, 'asis-cierre-evidencias');
        assert.deepEqual(paths, [old]);
        operations.push('delete');
        return { error: status === 200 ? null : new Error('Ensayo de error de Storage') };
      } }) }
    }
  });
  const request = () => new Request('https://test.example/function', {
    method: 'POST', headers: { Authorization: 'Bearer a.' + payload + '.c' },
    body: JSON.stringify({ action: 'batch', id: other, paths: ['intruso'], bucket: 'otro' })
  });
  assert.equal((await handler(request())).status, 503);
  assert.deepEqual(operations.splice(0), ['claim', 'delete']);
  status = 200;
  assert.deepEqual(await (await handler(request())).json(), { done: true });
  assert.deepEqual(operations.splice(0), ['claim', 'delete', 'ack']);
  deny = true;
  assert.equal((await handler(request())).status, 403);
  assert.deepEqual(operations, ['claim']);
});

test('el recordatorio permite cancelar y solo el segundo paso confirma el retiro', async t => {
  const dashboard = new JSDOM(readFileSync('dashboard.html', 'utf8'));
  const html = ['#retirement-panel', '#retirement-dialog']
    .map(selector => dashboard.window.document.querySelector(selector).outerHTML).join('');
  dashboard.window.close();
  const { window } = new JSDOM(html, { url: 'https://app.example', runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => window.close());
  const element = name => window.document.getElementById('retirement-' + name);
  const dialog = element('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => {
    dialog.open = false;
    dialog.dispatchEvent(new window.Event('close'));
  };
  element('panel').getClientRects = () => element('panel').hidden ? [] : [{}];
  window.eval(readFileSync('assets/js/dashboard-evidence-retirement.js', 'utf8'));

  const calls = [];
  const status = { available: false, enabled: false, open: false, from: '2026-12-01', to: '2026-12-13', dayMs: 60000 };
  const plan = { from: status.from, to: status.to, count: 19, bytes: 2500000, token: 'prueba' };
  const api = {
    functions: { invoke: async (_name, { body }) => {
      calls.push(body);
      if (body.action === 'settings') status.enabled = body.enabled;
      if (body.action === 'preview') return { data: plan };
      if (body.action === 'start') return { data: { ...plan, id: other } };
      if (body.action === 'batch') {
        status.available = false;
        return { data: { done: true, count: 19, advanced: true, retired: 19, freed: 2500000 } };
      }
      return { data: { ...status } };
    } }
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await window.KJAEvidenceRetirement.load(api, actor);
  assert.equal(element('review').hidden, true);
  element('reminder').click();
  await settle();
  status.open = status.available = true;
  await window.KJAEvidenceRetirement.load(api, actor);
  assert.equal(dialog.open, true);
  assert.match(element('detail').textContent, /1.+13 de diciembre de 2026/);
  element('next').click();
  await settle();
  assert.equal(element('step').textContent, 'Paso 1 de 2');
  assert.equal(element('summary').hidden, false);
  assert.equal(element('summary-count').textContent, '19');
  assert.match(element('summary-size').textContent, /2[.,]5 MB/);
  element('next').click();
  assert.equal(element('step').textContent, 'Paso 2 de 2');
  assert.equal(element('next').disabled, true);
  element('close').click();
  assert.equal(calls.some(c => c.action === 'start'), false);
  element('review').click();
  await settle();
  element('next').click();
  const field = element('confirm-input');
  field.value = 'ELIMINAR';
  field.dispatchEvent(new window.Event('input'));
  element('next').click();
  await settle();
  assert.deepEqual(calls.filter(c => c.action === 'start' || c.action === 'batch').map(c => JSON.parse(JSON.stringify(c))), [
    { action: 'start', token: 'prueba', confirmation: 'ELIMINAR' },
    { action: 'batch', id: other }
  ]);
  assert.match(element('title').textContent, /Retiro completado/);
});

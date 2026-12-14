import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {makeRetirementPlan,retire} from '../scripts/retire-evidence-no-backup.mjs';
import {PROJECT} from '../scripts/evidence-retirement-manifest.mjs';
const lot='kja-sin-respaldo-2026-10-11-'+'a'.repeat(16);

async function database(){
  const db=new PGlite();
  await db.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;
    create table storage.objects(id uuid,bucket_id text,name text,metadata jsonb,created_at timestamptz,updated_at timestamptz);
    create table storage.buckets(id text,public boolean,versioning_status text);
    insert into storage.buckets values('asis-cierre-evidencias',false,'DISABLED'),('asis-evidencias',false,'DISABLED');
    create table asis_entrega_archivos(id int,entrega_id int,path text);
    create table asis_entregas_diarias(id int,fecha date,estado text,revision_estado text);
    create table asis_registros(id int,fecha date,evidencia_path text,estado text,horas numeric);
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
    create function asis_es_miembro() returns boolean language sql as $$select true$$;
    create function dash_sesion_vigente() returns boolean language sql as $$select true$$;
    create function puede_ver_colab(bigint) returns boolean language sql as $$select true$$;
    create function asis_rol() returns text language sql as $$select 'direccion'::text$$;
    create function dash_colab() returns bigint language sql as $$select 1::bigint$$;
    create function dash_nivel() returns text language sql as $$select 'colaborador'::text$$;
    insert into asis_entregas_diarias values(1,'2026-11-01','completo','observada'),(2,'2026-12-01','completo','pendiente');
    insert into asis_entrega_archivos values(1,1,'2026/11/01/1/a.jpg');
    insert into asis_registros values(1,'2026-11-01','2026/11/1/b.jpg','P',6);
    insert into storage.objects values('00000000-0000-0000-0000-000000000001','asis-cierre-evidencias','2026/11/01/1/a.jpg','{"size":100,"mimetype":"image/jpeg","eTag":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}','2026-11-01','2026-11-01');`);
  for(const file of ['supabase/dashboard_133_archivo_evidencias.sql','supabase/migrations/20261212201335_retiro_imagenes_sin_respaldo.sql'])await db.exec(fs.readFileSync(file,'utf8'));
  const refs=(await db.query("select * from asis_retiro_referencias_actuales('asis-cierre-evidencias',$1)",[['2026/11/01/1/a.jpg']])).rows[0];
  const object={id:'00000000-0000-0000-0000-000000000001',bucket_id:'asis-cierre-evidencias',name:refs.path,bytes:100,mime:'image/jpeg',etag:'a'.repeat(32),created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z',referencias_md5:refs.huella,referencias:1,primera_fecha:'2026-11-01',ultima_fecha:'2026-11-01'};
  const prepare=async(objects=[object],l=lot)=>(await db.query("select asis_archivo_preparar_retiro_sin_respaldo('asis-cierre-evidencias',$1,$2) d",[JSON.stringify(objects),l])).rows[0].d;
  const confirm=async(l=lot)=>(await db.query("select asis_archivo_confirmar_retiro_sin_respaldo('asis-cierre-evidencias',$1,$2) n",[[object.name],l])).rows[0].n;
  return {db,object,prepare,confirm};
}
test('los lotes preservan estados, no declaran respaldo y reanudan una retirada interrumpida',async()=>{
  const h=await database();try{
    await h.db.exec(fs.readFileSync('supabase/migrations/20261212201335_retiro_imagenes_sin_respaldo.sql','utf8'));
    const a=await h.prepare();assert.equal(a.prepared.length,1);assert.equal(a.skipped,0);
    assert.equal((await h.prepare()).prepared.length,1);
    const audit=(await h.db.query('select sha256,respaldo_id,respaldado_at,retirado_at from asis_archivos_archivados')).rows[0];assert.ok(Object.values(audit).every(v=>v===null));
    await assert.rejects(h.confirm(),/Todavía existen/);
    // Solo una base ficticia: simula que la API Storage ya retiró los bytes.
    await h.db.exec('delete from storage.objects');
    assert.equal((await h.prepare()).recovered[0].confirmed,false);
    assert.equal(await h.confirm(),1);assert.equal((await h.prepare()).recovered[0].confirmed,true);
    assert.equal((await h.db.query('select * from asis_entregas_diarias where id=1')).rows[0].revision_estado,'observada');
    assert.equal((await h.db.query('select * from asis_registros')).rows[0].horas,'6');
    for(const role of ['anon','authenticated'])for(const func of ['asis_archivo_preparar_retiro_sin_respaldo(text,jsonb,text)','asis_retiro_referencias_actuales(text,text[])','asis_archivo_confirmar_retiro_sin_respaldo(text,text[],text)'])assert.equal((await h.db.query('select has_function_privilege($1,$2,$3) allowed',[role,func,'execute'])).rows[0].allowed,false);
  }finally{await h.db.close();}
});
test('detecta cambios de revisión, nuevas referencias, versiones de imagen y auditoría ajena',async()=>{
  const h=await database();try{
    await h.db.exec("update asis_entregas_diarias set revision_estado='aprobada' where id=1");assert.equal((await h.prepare()).skipped,1);
    await h.db.exec("update asis_entregas_diarias set revision_estado='observada' where id=1;insert into asis_entrega_archivos values(2,2,'2026/11/01/1/a.jpg')");assert.equal((await h.prepare()).skipped,1);
    await h.db.exec("delete from asis_entrega_archivos where id=2;update storage.objects set updated_at='2026-12-02'");assert.equal((await h.prepare()).skipped,1);
    await h.db.exec("update storage.objects set updated_at='2026-11-01'");await h.prepare();assert.equal((await h.prepare([h.object],lot.slice(0,-1)+'b')).skipped,1);
    await h.db.exec("delete from storage.objects;update asis_entregas_diarias set revision_estado='aprobada' where id=1");await assert.rejects(h.confirm(),/Cambiaron las referencias/);
  }finally{await h.db.close();}
});
test('bloquea lotes inválidos, rutas duplicadas y buckets con versionado',async()=>{
  const h=await database();try{
    await assert.rejects(h.prepare([h.object,h.object]),/repetidas/);await assert.rejects(h.prepare([],lot),/250/);
    await assert.rejects(h.prepare([h.object],'otro'),/inválido/);await assert.rejects(h.prepare([{...h.object,mime:'application/pdf'}]),/Metadatos/);
    await h.db.exec("update storage.buckets set versioning_status='ENABLED'");await assert.rejects(h.prepare(),/versiones/);
  }finally{await h.db.close();}
});

function manifest(){const object={id:'00000000-0000-0000-0000-000000000001',bucket_id:'asis-cierre-evidencias',name:'2026/11/01/1/a.jpg',bytes:100,mime:'image/jpeg',etag:'a'.repeat(32),created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z',referencias_md5:'b'.repeat(32),referencias:1,primera_fecha:'2026-11-01',ultima_fecha:'2026-11-01'};return {project:PROJECT,from:'2026-10-01',to:'2026-11-30',state:'backup_only_not_authorized_for_deletion',count:1,bytes:100,objects:[object]};}
async function temporary(fn){const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'kja-retirement-'));try{await fn(dir);}finally{await fsp.rm(dir,{recursive:true,force:true});}}
function transport(plan,{oldUI=false,errorDelete=false,recovered=false,changed=false,invalid=false}={}){
  const calls=[],object=plan.objects[0];return {calls,fetchImpl:async(url,options)=>{
    calls.push({url,method:options.method,body:options.body});
    if(url.endsWith('/dashboard.html')){assert.equal(options.headers,undefined);return new Response('<script src="assets/js/evidence-archive.js?v=2"></script>');}
    if(url.includes('/assets/js/evidence-archive.js'))return new Response(oldUI?'El archivo fue respaldado':'/* archive-retirement-no-backup:v1 */');
    if(url.includes('/asis_archivo_preparar_'))return Response.json({prepared:changed||recovered?[]:[{name:invalid?'fuera-del-plan':object.name,id:object.id,bytes:100}],recovered:recovered?[{name:object.name,id:object.id,bytes:100,confirmed:false}]:[],skipped:changed?1:0});
    if(options.method==='DELETE'){assert.match(url,/\/storage\/v1\/object\/asis-cierre-evidencias$/);assert.deepEqual(JSON.parse(options.body).prefixes,[object.name]);return errorDelete?new Response('',{status:429}):Response.json([]);}
    if(url.includes('/asis_archivo_confirmar_'))return Response.json(1);
    throw Error('Petición inesperada: '+url);
  }};
}
test('el ejecutor solo retira rutas validadas por API, confirma y nunca descarga imágenes',()=>temporary(async dir=>{
  const plan=makeRetirementPlan(manifest()),t=transport(plan);const result=await retire(plan,dir,{key:'test-key',fetchImpl:t.fetchImpl,pause:async()=>{}});
  assert.equal(result.complete,true);assert.equal(result.confirmed,1);assert.equal(result.freedBytesThisRun,100);assert.equal(result.requests,5);
  assert.equal(t.calls.filter(c=>c.method==='DELETE').length,1);assert.equal(t.calls.filter(c=>c.method==='GET').length,2);
  const saved=await fsp.readFile(path.join(dir,'retirement-no-backup-progress.json'),'utf8');assert.doesNotMatch(saved,/test-key/);
}));
test('sin acceso, visor antiguo o respuesta ajena al plan no borra',()=>temporary(async dir=>{
  const plan=makeRetirementPlan(manifest());await assert.rejects(retire(plan,dir),/Falta acceso/);
  for(const opts of [{oldUI:true},{invalid:true}]){const t=transport(plan,opts);await assert.rejects(retire(plan,dir,{key:'test',fetchImpl:t.fetchImpl,pause:async()=>{}}));assert.equal(t.calls.filter(c=>c.method==='DELETE').length,0);}
}));
test('las claves secret modernas se envían solo como apikey y nunca como JWT',()=>temporary(async dir=>{
  const plan=makeRetirementPlan(manifest()),t=transport(plan);let checked=false;
  await retire(plan,dir,{key:'sb_secret_test_only',pause:async()=>{},fetchImpl:async(url,options)=>{if(url.startsWith('https://'+PROJECT+'.supabase.co')){checked=true;assert.equal(options.headers.apikey,'sb_secret_test_only');assert.equal(options.headers.Authorization,undefined);}return t.fetchImpl(url,options);}});
  assert.equal(checked,true);
}));
test('429 detiene sin reintentos; cambios se excluyen y retiros previos se recuperan sin repetir DELETE',()=>temporary(async dir=>{
  const plan=makeRetirementPlan(manifest()),failed=transport(plan,{errorDelete:true});await assert.rejects(retire(plan,dir,{key:'test',fetchImpl:failed.fetchImpl,pause:async()=>{}}),/HTTP 429/);assert.equal(failed.calls.filter(c=>c.method==='DELETE').length,1);
  const changed=transport(plan,{changed:true}),r=await retire(plan,dir,{key:'test',fetchImpl:changed.fetchImpl,pause:async()=>{}});assert.equal(r.skipped,1);assert.equal(changed.calls.filter(c=>c.method==='DELETE').length,0);
  const recovered=transport(plan,{recovered:true}),resume=await retire(plan,dir,{key:'test',fetchImpl:recovered.fetchImpl,pause:async()=>{}});assert.equal(resume.confirmed,1);assert.equal(resume.freedBytesThisRun,0);assert.equal(recovered.calls.filter(c=>c.method==='DELETE').length,0);
}));

// Retiro definitivo de una selección exacta. Sin descargar contenido, SQL de logs ni borrados de tablas.
// Plan local por defecto. --execute requiere acceso administrativo a Storage y el visor ya publicado.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {validateManifest,PROJECT} from './evidence-retirement-manifest.mjs';
const API=`https://${PROJECT}.supabase.co`;
const SITE='https://www.kjadmb.com';
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');

export function makeRetirementPlan(manifest){
  validateManifest(manifest);
  const objects=[...manifest.objects].sort((a,b)=>(a.bucket_id+'/'+a.name).localeCompare(b.bucket_id+'/'+b.name));
  const fingerprint=digest(JSON.stringify(objects));
  return {project:PROJECT,from:manifest.from,to:manifest.to,created_at:new Date().toISOString(),
    mode:'permanent-without-backup',lot:'kja-sin-respaldo-2026-10-11-'+fingerprint.slice(0,16),
    fingerprint,count:objects.length,bytes:objects.reduce((n,o)=>n+o.bytes,0),objects};
}
export function validatePlan(plan){
  if(plan?.project!==PROJECT||plan.mode!=='permanent-without-backup'||plan.from!=='2026-10-01'||plan.to!=='2026-11-30')throw Error('Plan ajeno al retiro sin respaldo.');
  validateManifest(plan);
  const expected=digest(JSON.stringify([...plan.objects].sort((a,b)=>(a.bucket_id+'/'+a.name).localeCompare(b.bucket_id+'/'+b.name))));
  if(expected!==plan.fingerprint||plan.lot!=='kja-sin-respaldo-2026-10-11-'+expected.slice(0,16))throw Error('El manifiesto cambió. Revisa el lote antes de ejecutarlo.');
}
export async function retire(plan,directory,{key,fetchImpl=fetch,pause=ms=>new Promise(r=>setTimeout(r,ms)),progress=()=>{}}={}){
  validatePlan(plan);
  if(!key)throw Error('Falta acceso administrativo a Storage. Introduce la clave solo en el lanzador local privado.');
  const root=path.resolve(directory),checkpoint=path.join(root,'retirement-no-backup-progress.json');
  let requests=0,approximateControlBytes=0;
  const headers={apikey:key,'Content-Type':'application/json',...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
  const state={project:PROJECT,lot:plan.lot,fingerprint:plan.fingerprint,complete:false,retired:[],skipped:[],requests:0};
  const save=async()=>{state.requests=requests;state.approximateControlBytes=approximateControlBytes;state.updated_at=new Date().toISOString();await fs.mkdir(root,{recursive:true});await fs.writeFile(checkpoint,JSON.stringify(state,null,2),{mode:0o600});};
  async function request(url,{method='GET',body,auth=true}={}){
    if(requests>=100)throw Error('Se alcanzó el límite de 100 peticiones. Revisa el progreso antes de continuar.');
    const data=body===undefined?undefined:JSON.stringify(body);requests++;approximateControlBytes+=data?Buffer.byteLength(data):0;
    const r=await fetchImpl(url,{method,redirect:'error',headers:auth?headers:undefined,body:data,signal:AbortSignal.timeout(30000)});
    if(!r.ok)throw Error(`HTTP ${r.status}; ejecución detenida sin reintentos automáticos.`);
    const text=await r.text();approximateControlBytes+=Buffer.byteLength(text);
    if(approximateControlBytes>15_000_000)throw Error('Se superó el presupuesto de tráfico de control.');
    return text;
  }
  const rpc=async(name,body)=>JSON.parse(await request(API+'/rest/v1/rpc/'+name,{method:'POST',body}));
  const assertSubset=(rows,input)=>{
    if(!Array.isArray(rows))throw Error('Respuesta de validación inválida.');
    const seen=new Set();
    for(const row of rows){const expected=input.find(i=>i.name===row.name&&i.id===row.id&&i.bytes===row.bytes);if(!expected||seen.has(row.name))throw Error('El servidor devolvió un objeto fuera del lote.');seen.add(row.name);}
  };
  try{
    const html=await request(SITE+'/dashboard.html',{auth:false});
    const match=html.match(/<script[^>]+src="([^"]*evidence-archive\.js[^" ]*)"/);
    if(!match)throw Error('No se encontró el visor publicado.');
    const asset=new URL(match[1],SITE);
    if(asset.origin!==SITE)throw Error('El visor no pertenece al sitio esperado.');
    const source=await request(asset.href,{auth:false});
    if(!source.includes('archive-retirement-no-backup:v1')||source.includes('fue respaldado'))throw Error('Publica el mensaje sin respaldo antes de eliminar imágenes.');
    for(const bucket of ['asis-cierre-evidencias','asis-evidencias']){
      const objects=plan.objects.filter(o=>o.bucket_id===bucket);
      for(let i=0;i<objects.length;i+=250){
        await pause(500);
        const input=objects.slice(i,i+250);
        const result=await rpc('asis_archivo_preparar_retiro_sin_respaldo',{p_bucket:bucket,p_objetos:input,p_lote:plan.lot});
        assertSubset(result.prepared,input);assertSubset(result.recovered,input);
        const selected=[...result.prepared,...result.recovered],names=selected.map(r=>r.name);
        if(new Set(names).size!==names.length||result.skipped!==input.length-selected.length)throw Error('Conteo de validación inconsistente.');
        state.skipped.push(...input.filter(o=>!names.includes(o.name)).map(o=>({bucket,name:o.name,id:o.id,reason:'objeto, referencias, versión o auditoría cambió'})));
        const recovered=result.recovered.filter(o=>!o.confirmed);
        if(recovered.length){const n=await rpc('asis_archivo_confirmar_retiro_sin_respaldo',{p_bucket:bucket,p_paths:recovered.map(o=>o.name),p_lote:plan.lot});if(n!==recovered.length)throw Error('Confirmación parcial de un retiro anterior.');}
        state.retired.push(...result.recovered.map(o=>({bucket,...o,recovered:true})));
        if(result.prepared.length){
          // Storage API elimina los bytes; ninguna consulta DELETE toca storage.objects.
          await request(API+'/storage/v1/object/'+encodeURIComponent(bucket),{method:'DELETE',body:{prefixes:result.prepared.map(o=>o.name)}});
          const n=await rpc('asis_archivo_confirmar_retiro_sin_respaldo',{p_bucket:bucket,p_paths:result.prepared.map(o=>o.name),p_lote:plan.lot});
          if(n!==result.prepared.length)throw Error('Retiro sin confirmación completa; revisar antes de reanudar.');
          state.retired.push(...result.prepared.map(o=>({bucket,...o,recovered:false})));
        }
        await save();progress({confirmed:state.retired.length,skipped:state.skipped.length,total:plan.count,requests});
      }
    }
    state.complete=state.retired.length+state.skipped.length===plan.count;
    state.freedBytesThisRun=state.retired.filter(o=>!o.recovered).reduce((n,o)=>n+o.bytes,0);
    await save();return {complete:state.complete,confirmed:state.retired.length,skipped:state.skipped.length,freedBytesThisRun:state.freedBytesThisRun,requests,approximateControlBytes};
  }catch(e){state.error=e.message;await save();throw e;}
}

async function main(){
  const args=process.argv.slice(2),directory=args.find(a=>!a.startsWith('--'));
  if(!directory)throw Error('Indica la carpeta privada del manifiesto.');
  const root=path.resolve(directory),source=JSON.parse((await fs.readFile(path.join(root,'manifest.json'),'utf8')).replace(/^\uFEFF/,''));
  const plan=makeRetirementPlan(source);
  await fs.writeFile(path.join(root,'retirement-no-backup-plan.json'),JSON.stringify(plan,null,2),{mode:0o600});
  console.log(JSON.stringify({mode:args.includes('--execute')?'permanent-without-backup':'plan-only',count:plan.count,bytes:plan.bytes,lot:plan.lot,maxBatch:250,maxRequests:100,imageDownloads:0,logQueries:0}));
  if(args.includes('--execute'))console.log(JSON.stringify(await retire(plan,root,{key:process.env.KJA_ARCHIVE_SERVICE_KEY,progress:info=>console.log(JSON.stringify(info))})));
}
if(process.argv[1]&&await fs.realpath(process.argv[1])===await fs.realpath(fileURLToPath(import.meta.url)))main().catch(e=>{console.error(e.message);process.exitCode=1;});

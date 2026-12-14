// Valida solo metadatos del lote de octubre/noviembre. No descarga ni respalda imágenes.
export const PROJECT='xadxmfgdxwplmhijagix';
const BUCKETS=new Set(['asis-evidencias','asis-cierre-evidencias']);
const UUID=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export function validateManifest(manifest){
  if(manifest?.project!==PROJECT||manifest.from!=='2026-10-01'||manifest.to!=='2026-11-30')throw Error('Proyecto o período fuera del alcance.');
  if(!Array.isArray(manifest.objects)||!manifest.objects.length||manifest.objects.length>6000||manifest.count!==manifest.objects.length)throw Error('Cantidad inválida de imágenes.');
  const seen=new Set();let bytes=0;
  for(const o of manifest.objects){
    if(!BUCKETS.has(o.bucket_id)||!UUID.test(o.id)||typeof o.name!=='string'||!o.name||o.name.includes('\\')||o.name.includes('\0')||o.name.startsWith('/')||o.name.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('Ruta o identificador inválido.');
    if(!['image/jpeg','image/png','image/webp'].includes(o.mime)||!Number.isSafeInteger(o.bytes)||o.bytes<=0||o.bytes>5_000_000||!/^[a-f\d]{32}$/i.test(String(o.etag||'').replaceAll('"','')))throw Error('Tamaño, tipo o checksum inválido.');
    if(!(o.primera_fecha>='2026-10-01'&&o.ultima_fecha<='2026-11-30'&&o.primera_fecha<=o.ultima_fecha)||!/^[a-f\d]{32}$/.test(o.referencias_md5)||!Number.isSafeInteger(o.referencias)||o.referencias<1)throw Error('Referencias sin verificar.');
    if(!(Date.parse(o.created_at)<Date.parse('2026-12-01T05:00:00Z'))||!(Date.parse(o.updated_at)<Date.parse('2026-12-01T05:00:00Z')))throw Error('Imagen posterior al corte.');
    const id=o.bucket_id+'/'+o.id,name=o.bucket_id+'/'+o.name;
    if(seen.has(id)||seen.has(name))throw Error('Imagen repetida.');seen.add(id);seen.add(name);bytes+=o.bytes;
  }
  if(bytes!==manifest.bytes||bytes>600_000_000)throw Error('El lote supera 600 MB o sus tamaños no coinciden.');
  return {count:manifest.count,bytes};
}

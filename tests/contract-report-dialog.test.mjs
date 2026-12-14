import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {contractFixture,contractHarness,contractPerson} from './helpers/contract-report-harness.mjs';

function setup(){
  const d=new JSDOM(fs.readFileSync('dashboard.html','utf8'),{runScripts:'outside-only'}),w=d.window,get=id=>w.document.getElementById(id);
  w.APP={sessionUid:'direccion-1',view:'gestion',adminSection:'reportes',access:{rol:'direccion',acceso_panel:true}};w.panelPermite=()=>true;
  const dialog=get('cr-export-dialog');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  const pending=[],downloads=[],built=[];
  w.db={rpc:()=>new Promise(resolve=>pending.push(resolve))};
  w.KJAContractPDF={load:async()=>{},build:snapshot=>{built.push(snapshot);return new Uint8Array([1,2]);}};
  w.URL.createObjectURL=()=> 'blob:contract-report';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
  w.setTimeout=()=>0;
  for(const file of ['contract-report-model','contract-report-dialog'])w.eval(fs.readFileSync(`assets/js/${file}.js`,'utf8'));
  const button=w.document.createElement('button');button.textContent='Exportar contratos';w.document.body.append(button);
  const open=async()=>{const done=w.KJAContractExport.open(button);pending.shift()({data:contractFixture()});await done;};
  const change=()=>get('cr-export-form').dispatchEvent(new w.Event('change',{bubbles:true}));
  return {w,get,dialog,pending,downloads,built,button,open,change};
}
const settle=()=>new Promise(r=>setImmediate(r));

test('el modal carga sin exportar y anuncia equipo completo antes de generar',async()=>{
  const h=setup(),done=h.w.KJAContractExport.open(h.button);
  assert.equal(h.dialog.open,true);assert.equal(h.get('cr-export-confirm').disabled,true);assert.equal(h.downloads.length,0);
  h.pending.shift()({data:contractFixture()});await done;
  assert.match(h.get('cr-export-summary').textContent,/34 colaboradores activos.*Todas las áreas/);assert.equal(h.get('cr-export-confirm').disabled,false);
  h.get('cr-export-confirm').click();await settle();
  assert.equal(h.built[0].rows.length,34);assert.equal(h.dialog.open,false);assert.equal(h.downloads.length,1);assert.equal(h.w.document.activeElement,h.button);
});
test('por área exige selección y filtra filas, indicadores y corte antes de generar',async()=>{
  const h=setup();await h.open();h.dialog.querySelector('input[value="area"]').checked=true;h.change();
  assert.equal(h.get('cr-area-wrap').hidden,false);assert.equal(h.get('cr-export-confirm').disabled,true);
  h.get('cr-export-area').value='name:Bienestar';h.change();assert.match(h.get('cr-export-summary').textContent,/10 colaboradores activos.*Bienestar/);
  h.get('cr-export-confirm').click();await settle();
  assert.equal(h.built[0].rows.length,10);assert.equal(h.built[0].counts.active,10);assert.equal(h.built[0].scopeLabel,'Bienestar');assert.equal(h.built[0].today,'2026-12-11');
  assert.ok(h.built[0].rows.every(r=>r.area==='Bienestar'));assert.match(h.downloads[0],/por-area/);
});
test('cancelar y Escape no generan archivos, devuelven foco y reinician alcance al reabrir',async()=>{
  const h=setup();await h.open();h.dialog.querySelector('input[value="area"]').checked=true;h.change();h.get('cr-export-cancel').click();
  assert.equal(h.dialog.open,false);assert.equal(h.downloads.length,0);assert.equal(h.w.document.activeElement,h.button);
  await h.open();assert.equal(h.dialog.querySelector('input[value="all"]').checked,true);
  h.dialog.dispatchEvent(new h.w.Event('cancel',{cancelable:true}));assert.equal(h.dialog.open,false);assert.equal(h.built.length,0);
});
test('error, reintento y vacío nunca exportan el corte anterior',async()=>{
  const h=setup(),p=h.w.KJAContractExport.open(h.button);h.pending.shift()({error:{message:'desconectado'}});await p;
  assert.equal(h.get('cr-export-confirm').disabled,true);assert.equal(h.get('cr-export-error').hidden,false);assert.equal(h.get('cr-export-retry').hidden,false);
  h.get('cr-export-retry').click();h.pending.shift()({data:{ok:true,hoy:'2026-12-11',personas:[]}});await settle();
  assert.match(h.get('cr-export-summary').textContent,/No hay colaboradores activos/);assert.equal(h.get('cr-export-confirm').disabled,true);assert.equal(h.downloads.length,0);
});
test('cerrar durante consulta o generación PDF descarta respuestas tardías',async()=>{
  const h=setup(),p=h.w.KJAContractExport.open(h.button),resolve=h.pending.shift();h.get('cr-export-cancel').click();resolve({data:contractFixture()});await p;assert.equal(h.dialog.open,false);
  await h.open();let finish;h.w.KJAContractPDF.load=()=>new Promise(r=>{finish=r;});h.get('cr-export-confirm').click();h.get('cr-export-cancel').click();finish();await settle();assert.equal(h.built.length,0);assert.equal(h.downloads.length,0);
});
test('rechaza visor, sesión cambiada y navegación fuera de Reportes',async()=>{
  const h=setup();h.w.APP.access.rol='visor';assert.equal(await h.w.KJAContractExport.open(h.button),false);assert.equal(h.pending.length,0);
  h.w.APP.access.rol='direccion';await h.open();h.w.APP.sessionUid='otra-cuenta';h.get('cr-export-confirm').click();await settle();assert.equal(h.downloads.length,0);
  h.w.APP.adminSection='overview';h.get('portal').dataset.adminSection='overview';await settle();assert.equal(h.dialog.open,false);
});
test('un error del generador mantiene alcance y permite reintentar',async()=>{
  const h=setup();await h.open();h.w.KJAContractPDF.load=async()=>{throw Error('sin biblioteca');};h.get('cr-export-confirm').click();await settle();
  assert.equal(h.dialog.open,true);assert.equal(h.get('cr-export-error').hidden,false);assert.equal(h.get('cr-export-confirm').disabled,false);
  h.w.KJAContractPDF.load=async()=>{};h.get('cr-export-confirm').click();await settle();assert.equal(h.downloads.length,1);
});
test('el alcance distingue áreas con el mismo nombre por su id y recalcula indicadores',()=>{
  const m=contractHarness().KJAContractReport,source=m.build({ok:true,hoy:'2026-12-11',personas:[contractPerson({id:1,area_id:1,area:'Equipo',contrato_fin_referencia:'2026-12-01'}),contractPerson({id:2,area_id:2,area:'Equipo',contrato_fin_referencia:'2027-03-01'})]});
  const scoped=m.scope(source,'id:2');assert.equal(scoped.rows.length,1);assert.equal(scoped.rows[0].id,2);assert.equal(scoped.counts.overdue,0);assert.equal(source.counts.overdue,1);assert.throws(()=>m.scope(source,'id:no-existe'),/Selecciona un área/);
});

test('sin permiso Gestión el modal no consulta ni exporta',async()=>{const h=setup();h.w.panelPermite=()=>false;assert.equal(await h.w.KJAContractExport.open(h.button),false);assert.equal(h.pending.length,0);assert.equal(h.dialog.open,false);});

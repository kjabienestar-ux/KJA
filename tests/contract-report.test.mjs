import test from 'node:test';
import assert from 'node:assert/strict';
import {contractHarness,contractPerson,contractFixture} from './helpers/contract-report-harness.mjs';
const build=personas=>contractHarness().KJAContractReport.build({ok:true,hoy:'2026-12-11',personas});

test('incluye todos los activos, vencidos primero, fin contractual sobre estimación y sin fecha al final',()=>{
  const rows=build([contractPerson({id:2,contrato_fin_referencia:'2026-12-30',resumen:{meta:100,cumplidas:80,fecha_fin_estimada:'2026-12-12'}}),contractPerson({id:3,activo:false}),contractPerson({id:4,contrato_fin_referencia:null}),contractPerson({id:1,contrato_fin_referencia:'2026-12-01'})]).rows;
  assert.deepEqual(Array.from(rows,r=>r.id),[1,2,4]);assert.equal(rows[0].days,-10);assert.equal(rows[0].tone,'overdue');
});
test('las barras de tiempo incluyen ambos días, limitan 0 a 100 y conservan el fin de hoy',()=>{
  const row=(start,end)=>build([contractPerson({contrato_inicio:start,contrato_fin_referencia:end})]).rows[0];
  assert.equal(row('2026-12-01','2026-12-20').contractProgress,11/20);
  assert.equal(row('2026-12-12','2026-12-20').contractProgress,0);
  assert.equal(row('2026-12-01','2026-12-11').contractProgress,1);
  assert.equal(row('2026-12-11','2026-12-11').status,'Finaliza hoy');
  assert.equal(row('2026-12-12','2026-12-01').contractProgress,null);
});
test('el corte exige fecha oficial válida y no recurre al reloj local',()=>{
  const m=contractHarness().KJAContractReport;
  for(const hoy of [null,'2026-02-30','invalid'])assert.throws(()=>m.build({ok:true,hoy,personas:[]}),/fecha oficial/);
  assert.throws(()=>m.build({ok:false,hoy:'2026-12-11',personas:[]}),/reporte válido/);
});
test('horas oficiales preservan fracciones y créditos; sin meta o contrato pendiente no es cero',()=>{
  const row=build([contractPerson({resumen:{meta:100,cumplidas:60.5,horas_no_laborables:10}})]).rows[0];
  assert.equal(row.hoursProgress,.605);assert.equal(row.remaining,39.5);assert.equal(row.done,60.5);
  for(const p of [contractPerson({resumen:{cumplidas:5}}),contractPerson({contrato_pendiente:true})]){const r=build([p]).rows[0];assert.equal(r.hoursProgress,null);assert.equal(r.estimate,null);}
});
test('mixtos no compensan horas entre etapas y proyectan hasta la última meta',()=>{
  let row=build([contractPerson({tipo_vinculo:'ambos',resumen:{meta:100,cumplidas:150,voluntariado:{meta:100,cumplidas:20,fecha_fin_estimada:'2027-01-30'}}})]).rows[0];
  assert.equal(row.hoursProgress,.6);assert.equal(row.remaining,80);assert.equal(row.complete,false);assert.equal(row.estimate,'2027-01-30');
  row=build([contractPerson({tipo_vinculo:'ambos',resumen:{meta:100,cumplidas:50,fecha_fin_estimada:'2026-12-30',voluntariado:{meta:100,cumplidas:20,fecha_fin_estimada:'2027-01-30'}}})]).rows[0];assert.equal(row.estimate,'2027-01-30');
  row=build([contractPerson({tipo_vinculo:'ambos'})]).rows[0];assert.equal(row.hoursProgress,null);assert.equal(row.estimate,null);
});
test('metas alcanzadas no inventan una fecha histórica ni dan de baja al colaborador',()=>{
  const c=contractHarness(),r=c.KJAContractReport.build({ok:true,hoy:'2026-12-11',personas:[contractPerson({resumen:{meta:100,cumplidas:120}})]}).rows[0];
  assert.equal(r.hoursProgress,1);assert.equal(r.remaining,0);assert.equal(r.estimate,null);assert.match(c.KJAContractReport.projection(r),/alcanzada/);
});
test('PDF real pagina sin partir personas, repite encabezados y pinta exactamente dos barras por fila',()=>{
  const c=contractHarness(),r=c.KJAContractReport.build(contractFixture()),api=c.jspdf.jsPDF.API,original=api.autoTable;let cells=[],options,tracks=0,pages=0;
  api.autoTable=function(o){options=o;const rounded=this.roundedRect;this.roundedRect=function(...args){if(args[3]===2)tracks++;return rounded.apply(this,args);};const result=original.call(this,{...o,didDrawCell:data=>{if(data.section==='body')cells.push(data.cell);o.didDrawCell(data);}});pages=this.internal.getNumberOfPages();return result;};
  const bytes=c.KJAContractPDF.build(r);assert.match(Buffer.from(bytes).toString('latin1').slice(0,8),/%PDF-1\./);assert.ok(pages>1);assert.equal(options.body.length,r.rows.length);assert.equal(tracks,r.rows.length*2+r.rows.reduce((n,row)=>n+Number(row.contractProgress>0)+Number(row.hoursProgress>0),0));assert.equal(options.rowPageBreak,'avoid');
  for(const cell of cells){assert.ok(cell.y>=55.9);assert.ok(cell.y+cell.height<=180.2);assert.ok(cell.x>=13.9);assert.ok(cell.x+cell.width<=283.2);}
});
test('un PDF vacío se bloquea',()=>{const c=contractHarness();assert.throws(()=>c.KJAContractPDF.build(c.KJAContractReport.build({ok:true,hoy:'2026-12-11',personas:[]})),/No hay colaboradores/);});

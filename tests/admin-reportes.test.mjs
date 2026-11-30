import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('dashboard.html');
function setup() {
  const dom = new JSDOM(html, {runScripts:'outside-only'});
  const w = dom.window;
  w.APP = {view:'gestion', adminSection:'reportes', sessionUid:'operador', access:{rol:'direccion', acceso_panel:true}};
  w.isoLima = () => '2026-11-30';
  w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  w.eval(read('assets/js/dashboard-reportes.js'));
  w.KJAReportes.render();
  return w;
}
test('Reportes refleja permisos de Dirección y abre el formato elegido', () => {
  const w = setup();
  let opened;
  w.KJASeguimiento = {openReport:type => { opened = type; }};
  const pending = w.document.querySelector('[data-report="pending"]');
  pending.click();
  assert.equal(opened,'pending');
  w.APP.access.rol = 'lider';
  w.KJAReportes.render();
  assert.equal(pending.closest('article').hidden,true);
  assert.equal(w.document.querySelector('[data-report="utp"]').closest('article').hidden,false);
  w.close();
});
test('UTP cruza institución, sede universitaria, estado activo y horario vigente', async () => {
  const w = setup();
  const base = {activo:true, horario_vigente:{1:{mod:'presencial'}}};
  const personas = [base, {...base, activo:false}, {...base, horario_vigente:{1:{mod:'virtual'}}}, base, base].map((p,i)=>({...p,id:i+1}));
  const names = ['UTP - Lima Centro','UTP Lima Centro','UTP Lima Centro','UTP Lima Norte','Otra Lima Centro'];
  w.db = {rpc:async name => ({data:{ok:true, personas:name==='dash_admin_equipo'?personas:names.map((institucion,i)=>({id:i+1,institucion}))}})};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  let selected;
  w.collectAttendanceReport = async people => {selected = people.map(p=>p.id); throw Error('Prueba de selección');};
  w.document.querySelector('[data-report="utp"]').click();
  await w.document.querySelector('#reports-period form').onsubmit({preventDefault(){}});
  assert.deepEqual([...selected],[1]);
  w.close();
});

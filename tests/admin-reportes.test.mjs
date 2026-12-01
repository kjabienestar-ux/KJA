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
test('las seis vistas previas son ficticias y permiten explorar hojas sin consultar datos', () => {
  const w = setup();
  let closed;
  w.HTMLDialogElement.prototype.close = function () { this.open = false; closed = true; };
  w.eval(read('assets/js/dashboard-reportes-preview.js'));
  w.db = {rpc:() => {throw Error('La vista previa no debe consultar datos');}};
  assert.equal(w.document.querySelector('[data-report="csv"]'),null);
  assert.equal(w.document.querySelector('[data-report="control"]'),null);
  for (const button of w.document.querySelectorAll('[data-preview]')) {
    button.click();
    const dialog = w.document.getElementById('reports-preview');
    assert.equal(dialog.open,true);
    assert.match(dialog.textContent,/personas y datos ficticios/);
    let hasSilhouette = false;
    for (const tab of dialog.querySelectorAll('[role="tab"]')) {
      tab.click();
      assert.equal(tab.getAttribute('aria-selected'),'true');
      assert.ok(dialog.querySelector('#reports-preview-panel').textContent.length > 50);
      hasSilhouette ||= !!dialog.querySelector('.preview-silhouette');
    }
    assert.ok(hasSilhouette);
    dialog.querySelector('[data-preview-close]').click();
    assert.equal(closed,true);
  }
  w.document.querySelector('[data-preview="pending"]').click();
  let configured;
  w.KJASeguimiento = {openReport:type => {configured = type;}};
  w.document.getElementById('reports-preview-configure').click();
  assert.equal(configured,'pending');
  w.APP.access.rol = 'lider';
  w.KJAReportes.render();
  w.document.querySelector('[data-preview="pending"]').click();
  assert.equal(w.document.getElementById('reports-preview').open,false);
  w.close();
});
test('asistencia y evidencias permite elegir personas, período y PDF desde Reportes', async () => {
  const w = setup();
  w.db = {rpc:async () => ({data:{ok:true, personas:[{id:1,nombre:'Persona ficticia',area:'Marketing'}]}})};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  w.KJAFacebookPDF = {load:async()=>{}};
  let saved, queried;
  w.collectAttendanceReport = async (people,range,progress,options) => {
    queried={people,range,options};
    return {reports:[{totals:{faltas:0}}]};
  };
  w.buildFocusedAttendancePdf = () => ({save:name=>{saved=name;}});
  w.document.querySelector('[data-report="individual"]').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  const form=w.document.querySelector('#reports-period form');
  form.elements.from.value='2026-11-01';
  form.elements.to.value='2026-11-20';
  form.elements.people.options[0].selected=true;
  form.elements.format.value='pdf';
  await form.onsubmit({preventDefault(){}});
  assert.equal(queried.people[0].id,1);
  assert.equal(queried.range.to,'2026-11-20');
  assert.equal(queried.options.signFiles,true);
  assert.match(saved,/2026-11-01_2026-11-20.pdf$/);
  assert.equal(w.APP.adminSection,'reportes');
  w.close();
});
test('Facebook descarga Excel y PDF del período elegido sin navegar',async()=>{
  const w=setup();
  w.URL.createObjectURL=()=> 'blob:test';
  w.URL.revokeObjectURL=()=>{};
  const downloads=[];
  w.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
  const calls=[];
  w.db={rpc:async(name,args)=>{
    calls.push({name,args});
    return {data:{filas:[{area:'Marketing',fecha:'2026-11-10'}]}};
  }};
  w.KJAAttendanceReport={period:(from,to)=>({from,to})};
  w.KJAFacebookReport={days:()=>{},matrix:(rows,from,to)=>[{area:rows[0].area,from,to}]};
  w.KJAFacebookExcel={build:(groups,meta)=>{assert.equal(meta.desde,'2026-11-10');return new Uint8Array([1]);}};
  w.KJAFacebookPDF={load:async()=>{},build:()=>new Uint8Array([2])};
  w.document.querySelector('[data-report="facebook"]').click();
  const form=w.document.querySelector('#reports-period form');
  form.elements.from.value='2026-11-10';
  form.elements.to.value='2026-11-15';
  for(const format of ['xlsx','pdf']){
    form.elements.format.value=format;
    await form.onsubmit({preventDefault(){}});
  }
  assert.equal(calls.length,2);
  assert.equal(calls[0].name,'dash_reporte_facebook');
  assert.equal(calls[0].args.p_hasta,'2026-11-15');
  assert.deepEqual(downloads,['KJA_facebook_2026-11-10_2026-11-15.xlsx','KJA_facebook_2026-11-10_2026-11-15.pdf']);
  assert.equal(w.APP.adminSection,'reportes');
  assert.equal(w.document.querySelectorAll('.report-file-icon').length,0);
  assert.ok(w.document.querySelector('[data-preview] svg'));
  w.close();
});

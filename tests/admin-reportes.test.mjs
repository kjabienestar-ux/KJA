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
      if (button.dataset.preview === 'facebook' && tab.dataset.sheet !== '0') {
        assert.equal(dialog.querySelector('thead th').textContent,'Colaborador / Área');
        const identity = dialog.querySelector('tbody th .preview-identity');
        assert.equal(identity.querySelector('.preview-person').textContent,'Alex Torres');
        assert.equal(identity.querySelector('small').textContent,'Marketing');
      }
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
// Los reportes del catálogo entregan su lógica al modal de Seguimiento: se captura la configuración que envían.
function captured(w, type) {
  let opened;
  w.KJASeguimiento = {openReport:(t, spec) => { opened = {type:t, spec}; return true; }};
  w.document.querySelector('[data-report="' + type + '"]').click();
  return opened;
}
const run = (spec, extra = {}) => spec.run({from:'2026-11-01', to:'2026-11-20', format:'xlsx', people:[], progress(){}, isCurrent:() => true, ...extra});

test('UTP cruza institución, sede universitaria, estado activo y horario vigente', async () => {
  const w = setup();
  const base = {activo:true, horario_vigente:{1:{mod:'presencial'}}};
  const personas = [base, {...base, activo:false}, {...base, horario_vigente:{1:{mod:'virtual'}}}, base, base].map((p,i)=>({...p,id:i+1}));
  const names = ['UTP - Lima Centro','UTP Lima Centro','UTP Lima Centro','UTP Lima Norte','Otra Lima Centro'];
  w.db = {rpc:async name => ({data:{ok:true, personas:name==='dash_admin_equipo'?personas:names.map((institucion,i)=>({id:i+1,institucion}))}})};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  let selected;
  w.collectAttendanceReport = async people => {selected = people.map(p=>p.id); throw Error('Prueba de selección');};
  const {type, spec} = captured(w, 'utp');
  assert.equal(type, 'utp');
  assert.equal(spec.title, 'UTP Lima Centro · presencial');
  assert.equal(spec.maxDays, undefined, 'UTP conserva su período libre');
  await assert.rejects(run(spec), /Prueba de selección/);
  assert.deepEqual([...selected],[1]);
  w.APP.access.rol = 'lider';
  assert.equal(spec.allowed(), true, 'Líder también descarga UTP');
  w.close();
});
test('asistencia y evidencias pide colaboradores y permite PDF en el modal', async () => {
  const w = setup();
  w.db = {rpc:async () => ({data:{ok:true, personas:[{id:1,nombre:'Persona ficticia',area:'Marketing'}]}})};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  w.KJAFacebookPDF = {load:async()=>{}};
  let saved, queried;
  w.collectAttendanceReport = async (people,range,progress,options) => { queried={people,range,options}; return {reports:[{totals:{faltas:0}}]}; };
  w.buildFocusedAttendancePdf = () => ({save:name=>{saved=name;}});
  const {spec} = captured(w, 'individual');
  assert.deepEqual([...spec.formats], ['xlsx','pdf']);
  const people = await spec.people();
  assert.equal(people[0].nombre, 'Persona ficticia');
  const result = await run(spec, {format:'pdf', people});
  assert.equal(queried.people[0].id,1);
  assert.equal(queried.range.to,'2026-11-20');
  assert.equal(queried.options.signFiles,true);
  assert.match(saved,/2026-11-01_2026-11-20.pdf$/);
  assert.equal(result.saved, true);
  assert.equal(result.detail, '1 colaborador');
  await assert.rejects(run(spec, {people:[]}), /Selecciona al menos un colaborador/);
  assert.equal(w.APP.adminSection,'reportes');
  w.close();
});
test('Facebook prepara Excel y PDF del período con tope de 93 días', async () => {
  const w = setup();
  const calls = [];
  w.db = {rpc:async (name,args) => { calls.push({name,args}); return {data:{filas:[{area:'Marketing',fecha:'2026-11-10'}]}}; }};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  w.KJAFacebookReport = {days:()=>{}, matrix:(rows,from,to)=>[{area:rows[0].area,from,to}]};
  w.KJAFacebookExcel = {build:(groups,meta)=>{assert.equal(meta.desde,'2026-11-10');return new Uint8Array([1]);}};
  w.KJAFacebookPDF = {load:async()=>{}, build:()=>new Uint8Array([2])};
  const {spec} = captured(w, 'facebook');
  assert.equal(spec.maxDays, 93);
  const names = [];
  for (const format of ['xlsx','pdf']) names.push((await run(spec, {from:'2026-11-10', to:'2026-11-15', format})).name);
  assert.equal(calls.length,2);
  assert.equal(calls[0].name,'dash_reporte_facebook');
  assert.equal(calls[0].args.p_hasta,'2026-11-15');
  assert.deepEqual(names,['KJA_facebook_2026-11-10_2026-11-15.xlsx','KJA_facebook_2026-11-10_2026-11-15.pdf']);
  assert.equal(w.document.getElementById('reports-period'), null, 'ya no existe el diálogo Desde/Hasta');
  assert.ok(w.document.querySelector('[data-preview] svg'));
  w.APP.access.rol = 'lider';
  assert.equal(spec.allowed(), false, 'Facebook sigue reservado a Dirección');
  w.close();
});
test('todos los reportes usan el calendario del modal: Asistencia y evidencias de punta a punta', async () => {
  const w = setup();
  w.TextEncoder = TextEncoder;
  w.URL.createObjectURL = () => 'blob:test';
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = () => {};
  w.eval(read('assets/js/seguimiento-excel.js'));
  const api = w.KJASeguimientoExcel.mount(w.document.body, () => ({date:'2026-11-30', today:'2026-11-30', owner:'a', allowed:false, active:true}), async () => ({}));
  w.KJASeguimiento = {openReport:(type, spec) => api.open(type, spec)};
  w.db = {rpc:async () => ({data:{ok:true, personas:[{id:1,nombre:'Persona ficticia',area:'Marketing'},{id:2,nombre:'Otra persona',area:'Clínica'}]}})};
  w.KJAAttendanceReport = {period:(from,to)=>({from,to})};
  w.KJAFacebookPDF = {load:async()=>{}};
  let asked;
  w.collectAttendanceReport = async (people, range) => { asked = {ids:people.map(p => p.id), range}; return {reports:[{totals:{faltas:0}}]}; };
  w.buildFocusedAttendancePdf = () => ({save:()=>{}});
  w.document.querySelector('[data-report="individual"]').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  const $ = id => w.document.getElementById(id), box = w.document.getElementById('seg-download-dialog');
  assert.equal(box.dataset.stage, 'config');
  assert.equal($('seg-download-title').textContent, 'Asistencia y evidencias');
  assert.equal(box.querySelectorAll('[data-period]').length, 3, 'Un día, Una semana y Fechas exactas');
  assert.equal($('seg-download-format').hidden, false);
  assert.equal($('seg-download-people').hidden, false);
  assert.equal($('seg-x-people').options.length, 2);
  assert.equal($('seg-x-download').disabled, true, 'sin colaboradores no descarga');
  $('seg-x-people').options[1].selected = true;
  $('seg-x-people').dispatchEvent(new w.Event('change'));
  assert.equal($('seg-x-people-status').textContent, '1 seleccionados');
  box.querySelector('[data-format="pdf"]').click();
  assert.match($('seg-x-download').textContent, /Descargar PDF/);
  box.querySelector('[data-period="range"]').click();
  $('seg-x-from').value = '2026-08-01'; $('seg-x-to').value = '2026-11-20';
  $('seg-x-to').dispatchEvent(new w.Event('change'));
  assert.equal($('seg-download-validation').hidden, true, 'más de 93 días sigue permitido en este reporte');
  $('seg-x-download').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(asked.ids, [2]);
  assert.deepEqual({...asked.range}, {from:'2026-08-01', to:'2026-11-20'});
  assert.equal(box.dataset.stage, 'success');
  assert.equal($('seg-download-filename').textContent, 'KJA_Asistencia_evidencias_2026-08-01_2026-11-20.pdf');
  assert.match($('seg-download-filedetail').textContent, /PDF · 1 colaborador/);
  w.close();
});
test('la sección Reportes tiene su propio scroll dentro de Gestión', () => {
  // #view-gestion es fijo con overflow oculto: sin esta regla, las tarjetas que no caben quedan inaccesibles.
  const css = read('assets/css/paginas/dashboard-reportes.css');
  assert.match(css, /#portal\.admin-wide #view-gestion > #admin-reportes-section \{[^}]*min-height: 0;[^}]*overflow-y: auto;/);
});

test('el catálogo presenta contratos como PDF y abre su modal solo para Dirección',()=>{
  const w=setup();let calls=0,last;
  w.KJAContractExport={open:button=>{calls++;last=button;}};
  const button=w.document.querySelector('[data-report="contratos"]'),card=button.closest('article');
  assert.equal(card.querySelector('.report-copy small').textContent,'PDF');
  button.click();assert.equal(last,button);assert.equal(calls,1);
  w.APP.access.rol='visor';w.KJAReportes.render();assert.equal(card.hidden,true);
  button.click();assert.equal(calls,1);w.close();
});

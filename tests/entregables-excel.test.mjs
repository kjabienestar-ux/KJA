import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const text = bytes => new TextDecoder().decode(bytes);
function api() {
  const dom = new JSDOM('', {runScripts:'outside-only'});
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  w.eval(read('assets/js/facebook-report-excel.js'));
  w.eval(read('assets/js/entregables-excel.js'));
  return {w, X:w.KJAEntregablesExcel};
}
/* Un día ficticio: Ana cumple todo; Beto llega tarde y le faltan RPE, Facebook y salida; Luis no marca;
   Caro está justificada pero comparte; Dani no labora; Eva está exenta de RPE. */
function day(date, {empty = false} = {}) {
  const at = (h, m) => date + 'T' + String(h + 5).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':00Z';
  const req = (rpe, fb, salida) => [{tipo:'rpe', completo:rpe}, {tipo:'comparticiones', completo:fb}, {tipo:'salida', completo:salida}];
  const person = (id, nombre, area_id, area, cierre, labora = true) => ({id, nombre, area_id, area, labora:empty ? false : labora, cierre:{aplica_jornada:empty ? false : undefined, requiere_rpe:true, requiere_salida:true, ...cierre}});
  const personas = [
    person(1, 'Ana Díaz', 1, 'Marketing', {estado:'completa', requisitos:req(true, true, true)}),
    person(2, 'Beto Paz', 1, 'Marketing', {estado:'en_curso', requisitos:req(false, false, false)}),
    person(3, 'Luis Ruiz', 2, 'Ponencia', {estado:'sin_entrada', requisitos:req(false, false, false)}),
    person(4, 'Caro Justificada', 1, 'Marketing', {justificado:true, estado:'justificado', requisitos:req(false, true, false)}),
    person(5, 'Dani Libre', 1, 'Marketing', {estado:'no_aplica', requisitos:[]}, false),
    person(6, 'Eva Presencial', 2, 'Ponencia', {estado:'completa', rpe_exento_presencial:true, requisitos:req(false, false, false)})
  ];
  const marks = {1:['P', at(7, 58), at(13, 2)], 2:['T', at(8, 20), null], 3:['', null, null], 4:['J', null, null], 5:['', null, null], 6:['P', at(8, 0), at(13, 0)]};
  return {
    close:{ok:true, fecha:date, personas},
    control:{ok:true, fecha:date, filas:personas.map(p => ({colaborador_id:p.id, colaborador:p.nombre, area_id:p.area_id, area:p.area, labora:p.labora, entrada_estado:marks[p.id][0], entrada_at:marks[p.id][1], salida_at:marks[p.id][2], cierre_estado:p.cierre.estado}))},
    facebook:empty ? [] : [{id:1, nombre:'Ana Díaz', area:'Marketing', fecha:date, estado:'con_evidencia'}, {id:2, nombre:'Beto Paz', area:'Marketing', fecha:date, estado:'sin_evidencia'}, {id:3, nombre:'Luis Ruiz', area:'Ponencia', fecha:date, estado:'en_plazo'}, {id:4, nombre:'Caro Justificada', area:'Marketing', fecha:date, estado:'con_evidencia'}, {id:5, nombre:'Dani Libre', area:'Marketing', fecha:date, estado:'no_programado'}]
  };
}
const states = r => ['entrada', 'rpe', 'facebook', 'salida'].map(k => r[k].estado).join(',');

test('fromDay evalúa entrada, RPE, Facebook y salida con las reglas de Seguimiento', () => {
  const {X} = api();
  const d = day('2026-11-02');
  const list = X.fromDay('2026-11-02', d.close, d.control, d.facebook, '2026-12-01');
  const by = Object.fromEntries(list.map(r => [r.colaborador, states(r)]));
  assert.deepEqual({...by}, {
    'Ana Díaz':'cumplido,cumplido,cumplido,cumplido',
    'Beto Paz':'tardanza,pendiente,pendiente,pendiente',
    'Luis Ruiz':'pendiente,pendiente,en_plazo,no_aplica',
    'Caro Justificada':'justificado,no_aplica,cumplido,no_aplica',
    'Eva Presencial':'cumplido,no_aplica,no_aplica,cumplido'
  }, 'Dani no labora ni comparte: no aparece');
  const ana = list.find(r => r.colaborador === 'Ana Díaz');
  assert.equal(ana.entrada.puntual, true);
  assert.equal(ana.salida.hora, '2026-11-02T18:02:00Z');
  const t = X.totals(list);
  assert.equal(t.esperados, 13);
  assert.equal(t.cumplidos, 8);
  assert.equal(t.tardanzas, 1);
  assert.equal(t.rpe.esperados, 3);
});

test('tres hojas con porcentajes reales, colores y textos seguros', () => {
  const {X} = api();
  const d = day('2026-11-02');
  const list = X.fromDay('2026-11-02', d.close, d.control, d.facebook, '2026-12-01');
  list[0].colaborador = '=HYPERLINK("x") <b>';
  const xml = text(X.build(X.dates('2026-11-01', '2026-11-30'), list, {scope:'Todas las áreas', updated:'prueba', today:'2026-12-01'}));
  for (const name of ['Por área', 'Por colaborador', 'Detalle']) assert.ok(xml.includes('name="' + name + '"'), name);
  assert.ok(xml.includes('sheet3.xml') && !xml.includes('sheet4.xml'));
  assert.ok(xml.includes('Colaboradores: 5 · Entregables esperados: 13 · Cumplidos: 8 · Pendientes: 5 · Tardanzas: 1 · Cumplimiento: 62 %'));
  assert.ok(xml.includes('=HYPERLINK(&quot;x&quot;) &lt;b&gt;'));
  assert.ok(!xml.includes('<f>'));
  assert.ok(xml.includes('numFmtId="9"'), 'porcentajes con formato de Excel');
  for (const label of ['Puntual · 07:58', 'Tardanza · 08:20', 'Sin entrada', 'Sin salida', 'Registrada · 13:02', 'Entregado', 'Justificada', 'En plazo']) assert.ok(xml.includes(label), label);
  assert.ok(xml.includes('02/11 · RPE, Facebook, Salida'), 'último pendiente de Beto');
  assert.ok(!xml.includes('PROVISIONAL'));
});

test('lo de hoy queda en plazo y «Solo días con pendientes» acota el Detalle', () => {
  const {X} = api();
  const d = day('2026-12-01');
  const list = X.fromDay('2026-12-01', d.close, d.control, d.facebook, '2026-12-01');
  const beto = list.find(r => r.colaborador === 'Beto Paz');
  assert.equal(states(beto), 'tardanza,en_plazo,pendiente,en_plazo');
  const xml = text(X.build(['2026-11-30', '2026-12-01'], list, {scope:'Marketing', updated:'prueba', today:'2026-12-01', onlyPending:true}));
  assert.ok(xml.includes('PROVISIONAL: incluye hoy'));
  assert.ok(xml.includes('Entregables esperados: 9 · Cumplidos: 8'));
  // La hoja Detalle es la última del libro: desde su encabezado solo debe quedar Beto, el único con un pendiente.
  const sheet3 = xml.slice(xml.lastIndexOf('Colaborador / Área'));
  assert.ok(sheet3.includes('Beto Paz') && !sheet3.includes('Ana Díaz') && !sheet3.includes('Eva Presencial'));
  assert.throws(() => X.build(['2026-11-30'], [], {scope:'x', updated:'y', today:'2026-12-01'}), /No hay entregables/);
  assert.throws(() => X.dates('2026-01-01', '2026-12-31'), /93 días/);
});

// El reporte se configura en el modal de descargas de Seguimiento, igual que Marcaciones (período con calendario).
function modal({fail = '', empty = false, formats = ['xlsx', 'pending', 'entregables']} = {}) {
  const dom = new JSDOM('<div id="root"></div>', {runScripts:'outside-only'});
  const w = dom.window, calls = [], blobs = [];
  w.TextEncoder = TextEncoder;
  w.URL.createObjectURL = blob => { blobs.push(blob); return 'blob:test'; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = () => {};
  for (const file of ['facebook-report-excel.js', 'entregables-excel.js', 'seguimiento-excel.js']) w.eval(read('assets/js/' + file));
  const ctx = {date:'2026-11-30', today:'2026-11-30', area:'', query:'', owner:'a', allowed:true, formats};
  const read_ = async (name, date) => {
    calls.push({name, date});
    if (fail === date) return {error:{message:'falla'}};
    const data = day(date, {empty});
    return {data:name === 'dash_admin_cierres' ? data.close : data.control};
  };
  const deliverables = {
    facebook:async (desde, hasta) => {
      calls.push({name:'dash_reporte_facebook', desde, hasta});
      const filas = [];
      for (let d = desde; d <= hasta; d = new Date(new Date(d + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10)) filas.push(...day(d, {empty}).facebook);
      return {data:{filas}};
    },
    areas:async () => ({data:{ok:true, personas:[{id:1, area_id:1, area:'Marketing'}, {id:3, area_id:2, area:'Ponencia'}]}})
  };
  const api = w.KJASeguimientoExcel.mount(w.document.getElementById('root'), () => ctx, read_, {deliverables});
  const $ = id => w.document.getElementById(id);
  const period = (from, to) => {
    w.document.querySelector('[data-period="range"]').click();
    $('seg-x-from').value = from; $('seg-x-to').value = to;
    $('seg-x-to').dispatchEvent(new w.Event('change'));
  };
  return {w, api, calls, blobs, $, period, tick:() => new Promise(resolve => setTimeout(resolve, 20))};
}

test('Entregables usa el mismo modal y calendario que Marcaciones, con sus propios filtros', async () => {
  const h = modal();
  h.api.open('entregables');
  await h.tick();
  const box = h.w.document.querySelector('dialog');
  assert.equal(box.dataset.stage, 'config');
  assert.equal(h.$('seg-download-title').textContent, 'Cumplimiento de entregables');
  assert.equal(h.$('seg-download-period').hidden, false, 'botones Un día, Una semana y Fechas exactas');
  assert.equal(box.querySelectorAll('[data-period]').length, 3);
  assert.equal(h.$('seg-download-scope').hidden, true);
  assert.equal(h.$('seg-download-deliverables').hidden, false);
  assert.deepEqual([...h.$('seg-x-area').options].map(o => o.textContent), ['Todas las áreas', 'Marketing', 'Ponencia']);
  assert.match(h.$('seg-x-download').textContent, /Descargar Excel/);
  h.period('2026-11-02', '2026-11-04');
  h.$('seg-x-area').value = '1';
  h.$('seg-x-query').value = 'beto';
  h.$('seg-x-download').click();
  await h.tick();
  assert.equal(box.dataset.stage, 'success');
  assert.equal(h.calls.filter(c => c.name === 'dash_reporte_facebook').length, 1);
  assert.deepEqual(h.calls.filter(c => c.name === 'dash_admin_control_diario').map(c => c.date).sort(), ['2026-11-02', '2026-11-03', '2026-11-04']);
  assert.equal(h.$('seg-download-filename').textContent, 'entregables-2026-11-02_2026-11-04.xlsx');
  assert.match(h.$('seg-download-filedetail').textContent, /por área, colaborador y detalle/);
  const xml = text(new Uint8Array(await h.blobs[0].arrayBuffer()));
  assert.ok(xml.includes('Beto Paz') && !xml.includes('Ana Díaz') && !xml.includes('Luis Ruiz'));
  assert.ok(xml.includes('Marketing · Búsqueda: beto'));
  h.w.close();
});

test('vacío, error de un día y opción oculta fuera del catálogo de Reportes', async () => {
  const e = modal({empty:true});
  e.api.open('entregables');
  e.period('2026-11-02', '2026-11-03');
  e.$('seg-x-download').click();
  await e.tick();
  assert.equal(e.w.document.querySelector('dialog').dataset.stage, 'empty');
  assert.equal(e.$('seg-download-state-title').textContent, 'No hay entregables para exportar');
  assert.equal(e.blobs.length, 0);
  e.w.close();
  const f = modal({fail:'2026-11-03'});
  f.api.open('entregables');
  f.period('2026-11-01', '2026-11-05');
  f.$('seg-x-download').click();
  await f.tick();
  assert.equal(f.w.document.querySelector('dialog').dataset.stage, 'error');
  assert.match(f.$('seg-download-description').textContent, /2026-11-03.*parcial/);
  assert.equal(f.blobs.length, 0);
  f.w.close();
  const s = modal({formats:null});
  s.api.open();
  assert.equal(s.w.document.querySelector('[data-download="entregables"]').hidden, true, 'Seguimiento diario conserva sus tres opciones');
  s.w.document.querySelector('[data-download="entregables"]').click();
  assert.equal(s.w.document.querySelector('dialog').dataset.stage, 'choose');
  s.w.close();
});

test('Reportes abre Entregables en el modal de Seguimiento y Líder no lo ve', () => {
  const dom = new JSDOM(read('dashboard.html'), {runScripts:'outside-only'});
  const w = dom.window;
  w.APP = {view:'gestion', adminSection:'reportes', sessionUid:'operador', access:{rol:'direccion', acceso_panel:true}};
  w.isoLima = () => '2026-11-30';
  w.eval(read('assets/js/dashboard-reportes.js'));
  let opened;
  w.KJASeguimiento = {openReport:type => { opened = type; }};
  w.KJAReportes.render();
  w.document.querySelector('[data-report="entregables"]').click();
  assert.equal(opened, 'entregables');
  assert.equal(w.document.getElementById('reports-deliverables-filters'), null, 'el diálogo Desde/Hasta ya no tiene filtros propios');
  w.APP.access.rol = 'lider';
  w.KJAReportes.render();
  assert.equal(w.document.querySelector('[data-report-card="entregables"]').hidden, true);
  w.close();
});

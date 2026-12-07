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
  for (const file of ['facebook-report-excel.js', 'attendance-brand-excel.js']) w.eval(read('assets/js/' + file));
  return w;
}
// Paquete ficticio con la forma de collectAttendanceReport: dos personas y una semana.
function bundle(to = '2026-11-06') {
  const day = (date, key, extra = {}) => ({date, key, arrival:key === 'faltas' ? '—' : '07:55', exit:'13:05', jornada:'Completa', sourceDay:{fecha:date, horas:5, cierre_estado:'completa'}, ...extra});
  const schedule = {1:{mod:'presencial', ini:'08:00', fin:'13:00'}, 2:{mod:'virtual', ini:'08:00', fin:'13:00'}, 3:{mod:'presencial', ini:'08:00', fin:'13:00'}, 6:{mod:'no_gestiona'}};
  return {range:{from:'2026-11-02', to}, files:[], reports:[
    {person:{id:2, nombre:'Zoe <Ruiz>', area:'Marketing', dni:'70000002', activo:true, contrato_inicio:'2026-03-01', horario_vigente:schedule},
      totals:{puntuales:2, tardanzas:1, faltas:1, incompletas:0}, note:'',
      days:[day('2026-11-02', 'puntuales'), day('2026-11-03', 'tardanzas', {arrival:'08:20'}), day('2026-11-04', 'faltas', {sourceDay:{horas:null}}), day('2026-11-05', 'puntuales'), day('2026-11-07', 'no_laborables')]},
    {person:{id:1, nombre:'Ana Díaz', area:'Clínica', dni:'70000001', activo:true, contrato_inicio:'2026-11-04', horario_vigente:schedule},
      totals:{puntuales:2, tardanzas:0, faltas:0, incompletas:0}, note:'',
      days:[day('2026-11-04', 'puntuales'), day('2026-11-05', 'justificados'), day('2026-11-06', 'puntuales')]}
  ]};
}

test('UTP con la estética de Facebook: cuatro hojas, banda de título, indicadores y nivel', () => {
  const w = api();
  const book = w.KJAAttendanceBrandExcel.create(bundle(), {title:'UTP Lima Centro · presencial', scope:'Sede UTP Lima Centro · 2 colaboradores', today:'2026-12-03', generatedAt:'2026-12-03T17:29:00Z'});
  assert.deepEqual([...book.sheets].map(s => s.name), ['Resumen', 'Asistencia mensual', 'Detalle diario', 'Horarios']);
  const resumen = book.sheets[0].xml;
  for (const label of ['UTP Lima Centro · presencial', 'PERÍODO CERRADO', 'Asistencia por colaborador', 'Puntualidad', 'Horas válidas', 'Total · 2 colaboradores', 'Excelente desde 90 %']) assert.ok(resumen.includes(label), label);
  assert.ok(resumen.includes('Zoe &lt;Ruiz&gt;'), 'texto escapado');
  assert.ok(resumen.indexOf('Ana Díaz') < resumen.indexOf('Zoe &lt;Ruiz&gt;'), 'orden por área y nombre');
  assert.match(resumen, /<f>J12<\/f>/, 'la tarjeta de asistencia toma la fila de total');
  assert.match(resumen, /<f>IF\(E11\+F11\+G11=0,&quot;—&quot;,\(E11\+F11\)\/\(E11\+F11\+G11\)\)<\/f><v>0.75<\/v>/, 'asistencia de Zoe: 3 de 4');
  assert.ok(resumen.includes('type="dataBar"') && resumen.includes('operator="equal"'));
  assert.ok(resumen.includes('<autoFilter ref="A9:M11"/>'));
  assert.ok(book.styles.includes('FF543329') && book.styles.includes('FF803828'), 'paleta marrón de Facebook');
  const mensual = book.sheets[1].xml;
  assert.ok(mensual.includes('Noviembre de 2026') && mensual.includes('2\nLU'));
  assert.match(mensual, /COUNTIF\(B\d+:AF\d+,&quot;P&quot;\)/);
  const detalle = book.sheets[2].xml;
  assert.ok(detalle.includes('Tardanza') && detalle.includes('08:20') && !detalle.includes('No laborable'), 'sin días no laborables');
  const horarios = book.sheets[3].xml;
  assert.ok(horarios.includes('Vigente al 03/12/2026') && horarios.includes('Presencial\n08:00 – 13:00'));
});

test('período que incluye hoy queda provisional y el libro se arma como XLSX', () => {
  const w = api();
  const bytes = w.KJAAttendanceBrandExcel.build(bundle('2026-12-03'), {title:'UTP Lima Centro · presencial', today:'2026-12-03'});
  const xml = text(bytes);
  assert.equal(bytes[0], 80);
  assert.ok(xml.includes('PROVISIONAL · Incluye hoy'));
  assert.ok(xml.includes('sheet4.xml') && !xml.includes('sheet5.xml'));
  assert.throws(() => w.KJAAttendanceBrandExcel.create({range:{from:'2026-11-01', to:'2026-11-02'}, reports:[]}), /al menos un colaborador/);
});

test('Asistencia y evidencias agrega sus archivos al Detalle diario', () => {
  const w = api();
  const b = bundle();
  b.reports[0].days[0].groups = {entrada:[{}], rpe:[{}], comparticiones:[{}, {}, {}, {}, {}], salida:[], asignado:[]};
  const conArchivos = w.KJAAttendanceBrandExcel.create(b, {title:'Asistencia y evidencias', today:'2026-12-03', evidence:true}).sheets[2].xml;
  assert.ok(conArchivos.includes('>Evidencias<') && conArchivos.includes('Foto de entrada · RPE · Facebook (5)'));
  assert.ok(conArchivos.includes('<autoFilter ref="A6:H'), 'el filtro incluye la columna nueva');
  const sinArchivos = w.KJAAttendanceBrandExcel.create(b, {title:'UTP Lima Centro · presencial', today:'2026-12-03'}).sheets[2].xml;
  assert.ok(!sinArchivos.includes('>Evidencias<') && sinArchivos.includes('<autoFilter ref="A6:G'));
});

test('Detalle diario: colaborador y área en la misma casilla y alto según el nombre', () => {
  const w = api();
  const b = bundle();
  b.reports[0].person.nombre = 'Maximiliana Esperanza Villavicencio Quispe de la Torre';
  const detalle = w.KJAAttendanceBrandExcel.create(b, {title:'UTP Lima Centro · presencial', today:'2026-12-03'}).sheets[2].xml;
  assert.ok(detalle.includes('>Colaborador / Área<') && !detalle.includes('>Área<'), 'una sola columna para nombre y área');
  assert.match(detalle, /<t xml:space="preserve">Ana Díaz\n<\/t><\/r><r><rPr><sz val="10"\/>[^]*?<t xml:space="preserve">Clínica<\/t>/, 'nombre en negrita y área debajo');
  const height = name => Number(detalle.match(new RegExp('<row r="\\d+" ht="(\\d+)" customHeight="1"><c r="A\\d+"[^>]*><v>\\d+</v></c><c r="B\\d+"[^>]*><is><r><rPr><b/><sz val="11"/><color rgb="FF36241E"/><rFont val="Calibri"/></rPr><t xml:space="preserve">' + name))[1]);
  assert.ok(height('Maximiliana') > height('Ana Díaz'), 'el nombre largo tiene una fila más alta');
  assert.ok(height('Ana Díaz') >= 40, 'el nombre corto también deja espacio para el área');
});

test('Reportes usa el nuevo Excel en UTP, Faltas y Asistencia y evidencias', async () => {
  const dom = new JSDOM(read('dashboard.html'), {runScripts:'outside-only'});
  const w = dom.window;
  w.APP = {view:'gestion', adminSection:'reportes', sessionUid:'operador', access:{rol:'direccion', acceso_panel:true}};
  w.isoLima = () => '2026-12-03';
  w.db = {rpc:async name => ({data:{ok:true, personas:name === 'dash_admin_equipo' ? [{id:1, activo:true, horario_vigente:{1:{mod:'presencial'}}}] : [{id:1, institucion:'UTP Lima Centro'}]}})};
  w.KJAAttendanceReport = {period:(from, to) => ({from, to})};
  w.collectAttendanceReport = async () => ({...bundle(), reports:bundle().reports.map(r => ({...r, totals:{...r.totals, faltas:1}}))});
  const used = [];
  w.KJAAttendanceBrandExcel = {build:(b, options) => { used.push(options.title + (options.evidence ? ' + evidencias' : '') + ' · ' + options.scope); return new Uint8Array([1]); }};
  w.KJAInternExcel = {buildFocused:() => { used.push('libro anterior'); return new Uint8Array([2]); }};
  w.eval(read('assets/js/dashboard-reportes.js'));
  const specs = {};
  w.KJASeguimiento = {openReport:(type, spec) => { specs[type] = spec; return true; }};
  for (const type of ['utp', 'faltas', 'individual']) w.document.querySelector('[data-report="' + type + '"]').click();
  const args = {from:'2026-11-02', to:'2026-11-06', format:'xlsx', people:[{id:1}], progress(){}, isCurrent:() => true};
  const names = [];
  for (const type of ['utp', 'faltas', 'individual']) names.push((await specs[type].run(args)).name);
  assert.deepEqual(used, ['UTP Lima Centro · presencial · Sede UTP Lima Centro · 2 colaboradores', 'Colaboradores con faltas · Solo quienes registran faltas · 2 colaboradores', 'Asistencia y evidencias + evidencias · Colaboradores seleccionados · 2 colaboradores']);
  assert.deepEqual(names, ['KJA_utp_2026-11-02_2026-11-06.xlsx', 'KJA_faltas_2026-11-02_2026-11-06.xlsx', 'KJA_individual_2026-11-02_2026-11-06.xlsx']);
  assert.ok(read('dashboard.html').includes('assets/js/attendance-brand-excel.js'));
  w.close();
});

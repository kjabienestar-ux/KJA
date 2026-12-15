import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const html = fs.readFileSync('dashboard.html', 'utf8');
const ui = fs.readFileSync('assets/js/dashboard-access-workbench.js', 'utf8');
const access = fs.readFileSync('assets/js/dashboard-admin-acceso.js', 'utf8');
const equipo = [
  {id:1, nombre:'Persona Uno', area:'Área A', dias_laborables:[1,2,3], horario_vigente:{'1':{mod:'presencial'}, '2':{mod:'virtual'}, '3':{mod:'presencial'}}},
  {id:2, nombre:'Persona Dos', area:'Área B', dias_laborables:[1,2], horario_semanal:{'1':{mod:'virtual'}}},
  {id:3, nombre:'Persona Tres', area:'Área C', dias_laborables:[4], horario_vigente:{'4':{mod:'opcional'}}},
];
// KJA-059 · Reglas de marcado con tolerancia presencial y virtual.
function setup(tolerancias) {
  const dom = new JSDOM(html, {runScripts:'outside-only'}), w = dom.window, d = w.document, calls = [];
  w.matchMedia = () => ({matches:true, addEventListener(){}});w.requestAnimationFrame = cb => cb();w.prepareOfficeMap = () => {};
  w.eval(ui);
  w.$ = id => d.getElementById(id);w.esc = value => String(value).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);w.confirm = () => true;w.toast = text => calls.push(['toast', text]);
  w.initials = name => String(name).split(/\s+/).slice(0, 2).map(x => x[0]).join('');
  w.eval(access);
  w.loadAdminAccess = async () => calls.push(['recargar']);
  w.db = {rpc: async (name, args) => {calls.push([name, args]);return {data:{ok:true}};}};
  w.APP = {access:{rol:'direccion'}, adminAccess:{config:{tolerancia_min:15, activo:true}, resumen:{}, personas:[], tolerancias, equipo}};
  w.renderAccessModalities(w.APP.adminAccess.config);
  return {w, d, calls, save: () => w.saveAccessSettings({preventDefault(){}})};
}

test('sin el SQL instalado: ambas modalidades muestran la general, bloqueadas y con aviso; se guarda como antes', async () => {
  const {w, d, calls, save} = setup({error:{code:'PGRST202', message:'Could not find the function public.dash_admin_tolerancias'}});
  const presencial = d.getElementById('admin-access-tolerance-presencial'), virtual = d.getElementById('admin-access-tolerance-virtual');
  assert.equal(presencial.value, '15');assert.equal(virtual.value, '15');
  assert.equal(presencial.readOnly, true);assert.equal(virtual.readOnly, true);assert.equal(d.getElementById('admin-access-modalities').dataset.state, 'pendiente');
  assert.equal(d.getElementById('admin-access-tolerance').closest('label').hidden, false, 'la tolerancia general sigue editable');
  assert.match(d.getElementById('admin-access-modalities-note').textContent, /Falta instalar el cambio en Supabase \(KJA-059\).*15 min/);
  assert.ok(d.querySelector('#aw-panel-reglas .aw-rule-options #admin-access-modalities'), 'el bloque vive en la columna de reglas');
  await save();
  assert.deepEqual(calls.map(c => c[0]), ['dash_admin_guardar_reglas', 'recargar', 'toast']);
  w.close();
});

test('con el SQL instalado: cada modalidad se edita aparte y solo se guarda si cambió', async () => {
  const {w, d, calls, save} = setup({data:{ok:true, general:15, presencial:10, virtual:20}});
  const presencial = d.getElementById('admin-access-tolerance-presencial'), virtual = d.getElementById('admin-access-tolerance-virtual');
  assert.equal(presencial.value, '10');assert.equal(virtual.value, '20');assert.equal(presencial.readOnly, false);assert.equal(d.getElementById('admin-access-modalities').dataset.state, 'instalado');
  assert.equal(d.getElementById('admin-access-tolerance').closest('label').hidden, true, 'la general queda solo como respaldo');
  await save();
  assert.deepEqual(calls.map(c => c[0]), ['dash_admin_guardar_reglas', 'recargar', 'toast'], 'sin cambios no escribe la tolerancia por modalidad');
  calls.length = 0;presencial.value = '5';virtual.value = '25';
  await save();
  assert.deepEqual({...calls.find(c => c[0] === 'dash_admin_guardar_tolerancias')[1]}, {p_presencial:5, p_virtual:25});
  assert.match(calls.at(-1)[1], /presencial 5 min · virtual 25 min/);
  calls.length = 0;virtual.value = '121';
  await save();
  assert.equal(calls.length, 0, 'fuera de rango no escribe nada');
  assert.match(d.getElementById('admin-access-message').textContent, /presencial y la virtual .*0 y 120/);
  w.close();
});

test('cada modalidad lista a sus personas con los días, y avisa de los días opcionales', () => {
  const {w, d} = setup({data:{ok:true, general:15, presencial:10, virtual:20}});
  // Por área: [área, cantidad, [nombre, días marcados, días leídos por lector de pantalla]...].
  const people = mode => [...d.querySelectorAll(`#admin-access-people-${mode} .admin-modality-group`)].map(group => [
    group.querySelector('.admin-modality-area span').textContent, group.querySelector('.admin-modality-area small').textContent,
    ...[...group.querySelectorAll('.admin-modality-person')].map(li => [li.querySelector('b').textContent,
      [...li.querySelectorAll('.admin-modality-week i.on')].map(i => i.textContent).join(''), li.querySelector('.admin-modality-week').getAttribute('aria-label')])]);
  assert.equal(d.querySelector('#admin-access-people-presencial summary').textContent, '1 persona · Ver días');
  assert.deepEqual(people('presencial'), [['Área A', '1', ['Persona Uno', 'LX', 'Días: Lun, Mié']]]);
  assert.equal(d.querySelectorAll('#admin-access-people-presencial .admin-modality-week i').length, 7, 'semana completa de lunes a domingo');
  assert.equal(d.querySelector('#admin-access-people-presencial .avatar').textContent, 'PU');
  assert.deepEqual(people('virtual'), [['Área A', '1', ['Persona Uno', 'M', 'Días: Mar']], ['Área B', '1', ['Persona Dos', 'LM', 'Días: Lun, Mar']]], 'áreas en orden alfabético');
  assert.match(d.getElementById('admin-access-modalities-note').textContent, /1 persona tiene días opcionales/);
  w.close();
});

test('si falla otro error, Reglas de marcado sigue con la general y lo dice sin culpar a la instalación', () => {
  const {w, d} = setup({error:{code:'500', message:'timeout'}});
  assert.match(d.getElementById('admin-access-modalities-note').textContent, /No se pudo consultar la tolerancia por modalidad/);
  assert.equal(d.getElementById('admin-access-tolerance-virtual').readOnly, true);
  w.close();
});

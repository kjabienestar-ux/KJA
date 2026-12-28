import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const ui=read('assets/js/dashboard-jornada-partida.js');
const model=read('assets/js/dashboard-close-model.js');
const html=read('dashboard.html');
const dashboard=read('assets/js/dashboard.js');
const plan={entrada_1:'2026-12-28T12:00:00Z',salida_1:'2026-12-28T14:00:00Z',entrada_2:'2026-12-28T18:00:00Z',salida_2:'2026-12-28T20:00:00Z',horas_programadas:4,pendientes:2,paso:'salida_1',disponible:true,entrada_1_at:'2026-12-28T12:00:00Z'};

test('muestra cuatro pasos, evidencias solo en extremos y marca siguiente',()=>{
  const {window}=new JSDOM('<section hidden></section>',{runScripts:'outside-only'});
  window.eval(ui);window.eval(model);
  const section=window.document.querySelector('section'), api=window.KJAJornadaPartida;
  const clicks=[];api.render(section,plan,{onMark:p=>clicks.push(p)});
  assert.equal(section.hidden,false);
  assert.equal(section.querySelectorAll('li').length,4);
  assert.deepEqual([...section.querySelectorAll('li small')].map(e=>e.textContent),['Con evidencia','Sin foto','Sin foto','Con evidencia']);
  assert.equal(api.schedule(plan),'07:00–09:00 / 13:00–15:00');
  section.querySelector('button').click();assert.deepEqual(clicks,['salida_1']);
  api.render(section,{...plan,paso:'entrada_2',disponible:false});assert.equal(section.querySelector('button').disabled,true);
  api.render(section,{...plan,paso:'entrada_2',disponible:true},{busy:true});assert.equal(section.querySelector('button').disabled,true);
  api.render(section,{...plan,paso:'salida_2',pendientes:0});assert.equal(section.querySelector('button'),null);
  api.render(section,null);assert.equal(section.hidden,true);assert.equal(section.children.length,0);
  assert.equal(window.KJACloseModel.hasPendingWork({jornada_partida:plan}),true);
  const reasons=window.KJACloseModel.incompleteReasons(null,{estado:'incompleta',jornada_partida:plan});
  assert.ok(reasons.includes('Salida del primer turno'));assert.ok(reasons.includes('Entrada del segundo turno'));
});

test('dashboard conecta ambas vistas e impide cierre prematuro',()=>{
  const dom=new JSDOM(html);
  assert.ok(dom.window.document.getElementById('jornada-partida-desktop'));
  assert.ok(dom.window.document.getElementById('jornada-partida-mobile'));
  assert.ok(dom.window.document.querySelector('script[src*="dashboard-jornada-partida.js"]'));
  assert.match(dashboard,/db\.rpc\('dash_marcar_intermedio',\{p_paso:paso/);
  assert.match(dashboard,/renderJornadaPartida\(data\)/);
  assert.match(dashboard,/CLOSE_MODEL\.hasPendingWork\(APP\.cierre\)/);
});

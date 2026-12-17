import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';

test('los selectores de jornada y Facebook conservan horas anteriores y ofrecen los intervalos pedidos',async()=>{
  const dom=new JSDOM('<div id="admin-person-modal"><div id="admin-schedule-grid"><div class="admin-schedule-row"><input class="schedule-start" type="time" value="08:15"></div></div><div id="admin-facebook-schedule-grid"><div data-facebook-day="1"><input type="time" value="09:30"></div></div></div>',{runScripts:'outside-only'});
  try{
    vm.runInContext(fs.readFileSync('assets/js/dashboard-editor-time.js','utf8'),dom.getInternalVMContext());
    const [shift,facebook]=dom.window.document.querySelectorAll('.editor-clock-select');
    const values=select=>[...select.options].map(option=>option.value);
    assert.ok(values(shift).includes('08:15'));assert.ok(values(shift).includes('08:30'));assert.ok(!values(shift).includes('09:15'));
    assert.ok(values(facebook).includes('09:30'));assert.ok(values(facebook).includes('10:00'));assert.ok(!values(facebook).includes('10:30'));
    assert.equal(shift.value,'08:15');assert.equal(facebook.value,'09:30');
    shift.value='09:30';shift.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
    assert.equal(dom.window.document.querySelector('.schedule-start').value,'09:30');
  }finally{await new Promise(resolve=>setTimeout(resolve,0));dom.window.close();}
});

test('la jornada temporal ofrece medias horas y conserva minutos anteriores',async()=>{
  const dom=new JSDOM('<div id="admin-person-modal"><div class="pw-shift-day"><label><input data-pw-day-start type="time" value="08:15" aria-label="Entrada"></label></div></div>',{runScripts:'outside-only'});
  try{
    dom.window.matchMedia=()=>({matches:true,addEventListener(){}});
    vm.runInContext(fs.readFileSync('assets/js/dashboard-admin-field-controls.js','utf8'),dom.getInternalVMContext());
    dom.window.document.querySelector('.af-trigger').click();
    const minutes=[...dom.window.document.querySelectorAll('.af-clock-list')][1];
    assert.deepEqual([...minutes.querySelectorAll('button')].map(b=>b.textContent),['00','15','30']);
    assert.equal(minutes.querySelector('[aria-pressed="true"]').textContent,'15');
    [...minutes.querySelectorAll('button')].find(b=>b.textContent==='30').click();
    [...dom.window.document.querySelectorAll('.af-popup footer button')].find(b=>b.textContent==='Aplicar hora').click();
    assert.equal(dom.window.document.querySelector('input').value,'08:30');
  }finally{dom.window.dispatchEvent(new dom.window.Event('pagehide'));await new Promise(resolve=>setTimeout(resolve,0));dom.window.close();}
});

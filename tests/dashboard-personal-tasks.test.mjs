import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';

const html=fs.readFileSync(new URL('../dashboard.html',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../assets/js/dashboard-personal-tasks.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../assets/css/paginas/dashboard-personal-tasks.css',import.meta.url),'utf8');

function createDb(response){
  return {
    from(table){
      assert.equal(table,'dash_tareas_personales');
      const query={
        select(){return query},
        order(){return query},
        then(resolve,reject){return Promise.resolve(response).then(resolve,reject)}
      };
      return query;
    }
  };
}

function createWritableDb(){
  const state={rows:[],userId:'user-1',nextId:1};
  return {
    rows:state.rows,
    from(table){
      assert.equal(table,'dash_tareas_personales');
      let operation='select',payload=null,filter=null,single=false;
      const query={
        select(){return query},
        order(){return query},
        insert(value){operation='insert';payload=value;return query},
        update(value){operation='update';payload=value;return query},
        delete(){operation='delete';return query},
        eq(column,value){assert.equal(column,'id');filter=String(value);return query},
        single(){single=true;return query},
        maybeSingle(){single=true;return query},
        then(resolve,reject){
          const execute=()=>{
            let data;
            if(operation==='insert'){
              data={id:state.nextId++,usuario_id:state.userId,creado_at:'2026-12-30T15:00:00Z',actualizado_at:'2026-12-30T15:00:00Z',...payload};
              state.rows.push(data);
            }else if(operation==='update'){
              data=state.rows.find(row=>String(row.id)===filter)||null;
              if(data)Object.assign(data,payload,{actualizado_at:'2026-12-30T15:01:00Z'});
            }else if(operation==='delete'){
              const index=state.rows.findIndex(row=>String(row.id)===filter);
              data=index<0?null:state.rows.splice(index,1)[0];
            }else data=state.rows.slice();
            return {data:single?data:Array.isArray(data)?data:[data].filter(Boolean),error:null};
          };
          return Promise.resolve().then(execute).then(resolve,reject);
        }
      };
      return query;
    }
  };
}

async function waitFor(predicate,diagnostic=()=>null){
  for(let attempt=0;attempt<30;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  assert.fail(`La operación de tareas no terminó a tiempo: ${JSON.stringify(diagnostic())}`);
}

test('the personal board keeps task text as text and groups records by status',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only'});
  dom.window.eval(js);
  const maliciousTitle='<img src=x onerror=alert(1)>';
  const loaded=await dom.window.KJAPersonalTasks.load(createDb({data:[
    {id:1,titulo:maliciousTitle,descripcion:'Detalle privado',estado:'por_hacer',creado_at:'2026-12-30T15:00:00Z'},
    {id:2,titulo:'Terminar informe',descripcion:'',estado:'en_curso',creado_at:'2026-12-30T15:00:00Z'},
    {id:3,titulo:'Enviar resumen',descripcion:'',estado:'entregado',creado_at:'2026-12-30T15:00:00Z'}
  ],error:null}),'user-1');

  assert.equal(loaded,true);
  assert.equal(dom.window.document.querySelector('#personal-tasks-todo img'),null);
  assert.equal(dom.window.document.querySelector('#personal-tasks-todo h3').textContent,maliciousTitle);
  assert.equal(dom.window.document.querySelectorAll('#personal-tasks-todo .personal-task-card').length,1);
  assert.equal(dom.window.document.querySelectorAll('#personal-tasks-progress .personal-task-card').length,1);
  assert.equal(dom.window.document.querySelectorAll('#personal-tasks-done .personal-task-card').length,1);
  assert.equal(dom.window.document.getElementById('personal-tasks-todo-count').textContent,'1');
  dom.window.close();
});

test('a missing database migration is surfaced with the exact local migration path',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://portal.example/dashboard.html?demoTareas=1'});
  dom.window.eval(js);
  const loaded=await dom.window.KJAPersonalTasks.load(createDb({
    data:null,error:{code:'PGRST205',message:'table not found'}
  }),'user-1');

  assert.equal(loaded,false);
  const feedback=dom.window.document.getElementById('personal-tasks-feedback');
  assert.equal(feedback.getAttribute('role'),'alert');
  assert.match(feedback.textContent,/supabase\/dashboard_142_tareas_personales\.sql/);
  assert.equal(dom.window.document.getElementById('personal-tasks-retry').hidden,false);
  assert.equal(dom.window.document.getElementById('personal-tasks-demo-note').hidden,true);
  dom.window.close();
});

test('the local demo can be disabled to test a configured Supabase database',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost:3000/dashboard.html?demoTareas=0'});
  dom.window.eval(js);
  let remoteCalls=0;
  const client={
    from(table){
      remoteCalls++;
      return createDb({data:[],error:null}).from(table);
    }
  };
  assert.equal(await dom.window.KJAPersonalTasks.load(client,'user-1'),true);
  assert.equal(remoteCalls,1);
  assert.equal(dom.window.document.getElementById('personal-tasks-demo-note').hidden,true);
  dom.window.close();
});

test('local demo persists invented tasks in the browser without calling Supabase',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost:3000/dashboard.html'});
  const document=dom.window.document;
  const dialog=document.getElementById('personal-task-dialog');
  dialog.showModal=()=>{dialog.open=true};
  dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new dom.window.Event('close'))};
  let remoteCalls=0;
  const remoteDb={from(){remoteCalls++;throw new Error('No debe consultar Supabase en el demo local.')}};
  dom.window.eval(js);
  const loaded=await dom.window.KJAPersonalTasks.load(remoteDb,'user-1');

  assert.equal(loaded,true);
  assert.equal(remoteCalls,0);
  assert.equal(document.querySelectorAll('.personal-task-card').length,3);
  assert.equal(document.getElementById('personal-tasks-demo-note').hidden,false);

  document.getElementById('personal-tasks-new').click();
  document.getElementById('personal-task-title').value='Probar tarea local';
  document.getElementById('personal-task-description').value='Este cambio no sale del navegador.';
  document.getElementById('personal-task-form').dispatchEvent(
    new dom.window.Event('submit',{bubbles:true,cancelable:true})
  );
  await waitFor(()=>document.querySelectorAll('.personal-task-card').length===4);

  const created=document.querySelector('[data-task-card="4"] [data-task-status]');
  created.value='en_curso';
  created.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  await waitFor(()=>document.querySelector('#personal-tasks-progress [data-task-card="4"]'));

  document.querySelector('[data-task-card="4"] [data-task-action="edit"]').click();
  document.getElementById('personal-task-title').value='Tarea local editada';
  document.getElementById('personal-task-form').dispatchEvent(
    new dom.window.Event('submit',{bubbles:true,cancelable:true})
  );
  await waitFor(()=>document.querySelector('[data-task-card="4"] h3')?.textContent==='Tarea local editada');
  const storageKey='kja-demo-tasks:v1:user-1';
  const saved=JSON.parse(dom.window.localStorage.getItem(storageKey));
  assert.equal(saved.find(task=>task.id===4).titulo,'Tarea local editada');

  const reloaded=new JSDOM(html,{runScripts:'outside-only',url:'http://localhost:3000/dashboard.html'});
  reloaded.window.localStorage.setItem(storageKey,JSON.stringify(saved));
  reloaded.window.eval(js);
  let reloadRemoteCalls=0;
  const reloadDb={from(){reloadRemoteCalls++;throw new Error('No debe consultar Supabase en el demo local.')}};
  assert.equal(await reloaded.window.KJAPersonalTasks.load(reloadDb,'user-1'),true);
  assert.equal(reloaded.window.document.querySelector('[data-task-card="4"] h3').textContent,'Tarea local editada');
  assert.equal(reloadRemoteCalls,0);
  reloaded.window.close();

  dom.window.confirm=()=>true;
  document.querySelector('[data-task-card="4"] [data-task-action="delete"]').click();
  await waitFor(()=>!document.querySelector('[data-task-card="4"]'));
  assert.equal(JSON.parse(dom.window.localStorage.getItem(storageKey)).length,3);
  assert.equal(remoteCalls,0);
  dom.window.close();
});

test('a user can create a personal task and move it to another status',async()=>{
  const dom=new JSDOM(html,{runScripts:'outside-only'});
  const document=dom.window.document;
  const dialog=document.getElementById('personal-task-dialog');
  dialog.showModal=()=>{dialog.open=true};
  dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new dom.window.Event('close'))};
  dom.window.eval(js);
  const db=createWritableDb();
  await dom.window.KJAPersonalTasks.load(db,'user-1');

  document.getElementById('personal-tasks-new').click();
  document.getElementById('personal-task-title').value='Preparar informe semanal';
  document.getElementById('personal-task-description').value='Revisar avances del equipo';
  document.getElementById('personal-task-form').dispatchEvent(
    new dom.window.Event('submit',{bubbles:true,cancelable:true})
  );
  await waitFor(()=>db.rows.length===1,()=>({
    rows:db.rows,
    open:dialog.open,
    formError:document.getElementById('personal-task-form-error').textContent,
    feedback:document.getElementById('personal-tasks-feedback').textContent
  }));
  await waitFor(()=>document.querySelector('#personal-tasks-todo .personal-task-card'));
  assert.equal(db.rows[0].titulo,'Preparar informe semanal');
  assert.equal(db.rows[0].estado,'por_hacer');

  const status=document.querySelector('[data-task-status]');
  status.value='en_curso';
  status.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  await waitFor(()=>document.querySelector('#personal-tasks-progress .personal-task-card'));
  assert.equal(db.rows[0].estado,'en_curso');
  assert.equal(document.querySelector('#personal-tasks-todo .personal-task-card'),null);
  dom.window.close();
});

test('the view exposes the three task states and a separate optional personal workflow',()=>{
  const dom=new JSDOM(html);
  const document=dom.window.document;
  assert.ok(document.querySelector('#nav-tareas[data-view="tareas"]'));
  assert.ok(document.querySelector('#mobile-action-tasks[data-view="tareas"][hidden]'));
  assert.ok(document.querySelector('#view-tareas .personal-tasks-home[data-view="inicio"]'));
  assert.deepEqual(
    [...document.querySelectorAll('#view-tareas .personal-task-lane h2')].map(node=>node.textContent),
    ['Por hacer','En curso','Entregado']
  );
  assert.match(document.querySelector('#view-tareas .view-head p:last-child').textContent,/opcional/i);
  assert.match(css,/@media\(max-width:900px\)\{[\s\S]*?#view-tareas \.personal-tasks-home\{display:inline-flex\}/);
  assert.match(css,/@media\(max-width:900px\)\{[\s\S]*?\.personal-tasks-board\{grid-template-columns:1fr\}/);
  assert.match(css,/@media\(max-width:560px\)\{[\s\S]*?\.personal-task-list\{grid-template-columns:1fr\}/);
  dom.window.close();
});

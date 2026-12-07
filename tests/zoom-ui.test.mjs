import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
const html=fs.readFileSync('dashboard.html','utf8'),source=fs.readFileSync('assets/js/dashboard-zoom.js','utf8'),model=fs.readFileSync('assets/js/zoom-model.js','utf8');
const id='11111111-1111-4111-8111-111111111111';
const sample={id,topic:'Reunión <script>alert(1)</script>',status:'ready',type:3,revision:1,zoom_id:'97271980453',audience:'areas',area_ids:[1]};
function setup({admin=false,rpc,invoke,clipboard}={}){
 const elements=new Map();let opened=[],invocations=[];
 function el(id){if(elements.has(id))return elements.get(id);const e={id,hidden:false,value:'',textContent:'',innerHTML:'',disabled:false,open:false,listeners:{},dataset:{},setAttribute(){},focus(){},select(){},scrollIntoView(){},reset(){},close(){this.open=false;},showModal(){this.open=true;},querySelector(selector){return el(id+':'+selector);},querySelectorAll(){return [];},addEventListener(name,fn){this.listeners[name]=fn;}};elements.set(id,e);return e;}
 for(const match of html.matchAll(/\bid="([^"]+)"/g))el(match[1]);
 const window={KJAZoomEmbed:{open:row=>opened.push('embedded:'+row.id),reset(){}},location:{assign:url=>opened.push(url)},open:()=>({opener:{},location:{replace:url=>opened.push(url)},close:()=>opened.push('closed')})};
 const APP={identity:{hasPersonal:!admin,isSystem:admin},access:{rol:admin?'direccion':'visor',acceso_panel:admin},view:'zoom'};
 const data={ok:true,admin,meetings:[sample],areas:admin?[{id:1,nombre:'Marketing'}]:[],people:[],now:'2026-10-09T13:00:00Z'};
 const db={rpc:rpc||(async()=>({data})),functions:{invoke:async(name,{body})=>{invocations.push(body);return invoke?invoke(body):{data:{ok:true,url:'https://zoom.us/j/97271980453',hosts:[{id:'host',name:'Anfitrión',email:'host@example.com',type:2}]}};}}};
 const context=vm.createContext({window,document:{hidden:false,getElementById:id=>elements.get(id)||null},APP,db,navigator:{clipboard},URL,Intl,Date,console,crypto:webcrypto,setInterval:()=>1,clearInterval(){}});
 vm.runInContext(model,context);vm.runInContext(source,context);
 return {el,window,APP,invocations,opened,load:()=>window.KJAZoom.load()};
}

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const listed=(topic='Aviso ficticio')=>({data:{ok:true,admin:true,meetings:[{...sample,topic}],areas:[],people:[],now:'2026-11-06T15:00:00Z'}});

test('doce lecturas coincidentes comparten una consulta sin activar Zoom',async()=>{
 let done,calls=0;const s=setup({rpc:()=>{calls++;return new Promise(r=>done=r)}});
 const reads=Array.from({length:12},()=>s.load());assert.equal(calls,1);assert.ok(reads.every(p=>p===reads[0]));
 done(listed());await Promise.all(reads);assert.match(s.el('zoom-list').innerHTML,/Aviso ficticio/);assert.equal(s.invocations.length,0);
});
test('cambio de cuenta o permisos descarta respuestas del ambito anterior',async()=>{
 for(const change of [s=>s.APP.sessionUid='B',s=>s.APP.access.rol='otro',s=>s.APP.inicio={colaborador:{id:2,area_id:3}}]){
 const pending=[];const s=setup({rpc:()=>new Promise(r=>pending.push(r))});s.APP.sessionUid='A';const a=s.load();change(s);const b=s.load();
 assert.equal(pending.length,2);pending[1](listed('Actual'));await b;pending[0](listed('Obsoleto'));await a;
 assert.match(s.el('zoom-list').innerHTML,/Actual/);assert.doesNotMatch(s.el('zoom-list').innerHTML,/Obsoleto/);
 }
});
test('reset invalida lectura pendiente incluso al volver con la misma cuenta',async()=>{
 const pending=[];const s=setup({rpc:()=>new Promise(r=>pending.push(r))});const a=s.load();s.window.KJAZoom.reset();const b=s.load();
 pending[1](listed('Nueva sesion'));await b;pending[0](listed('Anterior'));await a;
 assert.match(s.el('zoom-list').innerHTML,/Nueva sesion/);assert.doesNotMatch(s.el('zoom-list').innerHTML,/Anterior/);
});
test('fallo de transporte libera la lectura para reintentar',async()=>{
 let reject,done,calls=0;const s=setup({rpc:()=>{calls++;return new Promise((r,j)=>{done=r;reject=j})}});
 const a=s.load();reject(Error('Sin conexion ficticia'));assert.equal(await a,false);assert.match(s.el('zoom-message').textContent,/Sin conexion/);
 const b=s.load();done(listed('Recuperada'));assert.equal(await b,true);assert.equal(calls,2);
});
test('perder elegibilidad durante una lectura evita pintar reuniones',async()=>{
 let done;const s=setup({rpc:()=>new Promise(r=>done=r)});const a=s.load();s.APP.identity.hasPersonal=false;
 done(listed('Privada'));assert.equal(await a,false);assert.doesNotMatch(s.el('zoom-list').innerHTML,/Privada/);
 assert.equal(await s.load(),false);
});
test('sincronizacion guardada inicia una lectura posterior sin compartir la anterior',async()=>{
 const pending=[];let calls=0;const s=setup({admin:true,rpc:()=>{calls++;return calls===1?Promise.resolve(listed('Inicial')):new Promise(r=>pending.push(r))}});
 await s.load();const before=s.load();
 const action=s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'sync'}})}});
 await tick();assert.equal(calls,3);assert.equal(s.invocations.length,1);assert.equal(s.invocations[0].action,'sync');
 pending[1](listed('Posterior'));await action;pending[0](listed('Obsoleta'));await before;
 assert.match(s.el('zoom-list').innerHTML,/Posterior/);assert.doesNotMatch(s.el('zoom-list').innerHTML,/Obsoleta/);
});
test('todos los elementos requeridos existen en el HTML real',()=>{
 const ids=[...source.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]);
 for(const id of ids)assert.ok(html.includes('id="'+id+'"'),id);
 const all=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);const zoomIds=all.filter(x=>x.startsWith('zoom-'));assert.equal(new Set(zoomIds).size,zoomIds.length);
});
test('colaborador ve acceso de participante, no gestión, y el texto se escapa',async()=>{
 const s=setup();await s.load();const output=s.el('zoom-list').innerHTML;
 assert.ok(output.includes('data-zoom="join"'));assert.equal(output.includes('data-zoom="start"'),false);assert.equal(output.includes('<script>'),false);
 assert.equal(s.el('zoom-new').hidden,true);assert.equal(s.el('zoom-import').hidden,true);
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'join'}})}});
 assert.deepEqual(s.opened,['https://zoom.us/j/97271980453']);assert.equal(s.invocations[0].action,'join');
});
test('administrador puede abrir edición preservando programación y cancelar exige diálogo',async()=>{
 const s=setup({admin:true});await s.load();
 assert.equal(s.el('zoom-new').hidden,false);assert.ok(s.el('zoom-list').innerHTML.includes('data-zoom="edit"'));assert.match(s.el('zoom-list').innerHTML,/zoom-primary zoom-join.*data-zoom="start"/);assert.match(s.el('zoom-daily-flow').textContent,/Iniciar y abrir salas/);
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'edit'}})}});
 assert.equal(s.el('zoom-form').hidden,false);assert.equal(s.el('zoom-schedule').value,'keep');
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'cancel'}})}});
 assert.equal(s.el('zoom-cancel-dialog').open,true);assert.equal(s.invocations.length,0);
});
test('respuesta pendiente de otra sesión se descarta al salir',async()=>{
 let resolve;const s=setup({rpc:()=>new Promise(r=>resolve=r)});const pending=s.load();s.window.KJAZoom.reset();
 resolve({data:{ok:true,admin:true,meetings:[sample],areas:[],people:[],now:'2026-10-09T13:00:00Z'}});await pending;
 assert.equal(s.el('zoom-list').innerHTML,'');assert.equal(s.el('zoom-new').hidden,true);assert.equal(s.el('nav-zoom').hidden,true);
});
test('un enlace de respuesta inseguro no se abre',async()=>{
 const s=setup({invoke:async()=>({data:{ok:true,url:'https://zoom.us.evil.test/j/1'}})});await s.load();
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'join'}})}});
 assert.deepEqual(s.opened,['closed']);assert.match(s.el('zoom-message').textContent,/no es válido/);
});
test('error de migración tiene mensaje recuperable y no muestra reuniones ficticias',async()=>{
 const s=setup({rpc:async()=>({error:{code:'PGRST202'}})});await s.load();assert.match(s.el('zoom-message').textContent,/pendiente de activación/);assert.equal(s.el('zoom-list').innerHTML,'');
});

test('reunión recurrente conserva el acceso aunque no haya próximas fechas devueltas por Zoom',async()=>{
 const s=setup({rpc:async()=>({data:{ok:true,admin:false,meetings:[{...sample,type:8,occurrences:[]}],areas:[],people:[],now:'2026-10-09T13:00:00Z'}})});
 await s.load();assert.ok(s.el('zoom-list').innerHTML.includes('data-zoom="join"'));
 assert.match(s.el('zoom-daily-flow').textContent,/reunión principal/);
 assert.match(s.el('zoom-daily-flow').textContent,/si esa opción está habilitada/);
});

test('agenda semanal ordena fechas de Lima, conserva una serie y permite navegar',async()=>{
 const dates=['2026-10-10T13:00:00Z','2026-10-05T13:00:00Z','2026-10-12T13:00:00Z'];
 const s=setup({rpc:async()=>({data:{ok:true,admin:false,meetings:[{...sample,type:8,occurrences:dates.map(start_time=>({start_time,duration:60}))}],now:'2026-10-09T13:00:00Z'}})});
 await s.load();
 const list=s.el('zoom-week-list').innerHTML;
 assert.match(list,/lunes, 5/);assert.match(list,/sábado, 10/);assert.equal((list.match(/zoom-week-session/g)||[]).length,2);
 assert.equal(list.includes('<script>'),false);
 s.el('zoom-week-next').onclick();assert.match(s.el('zoom-week-list').innerHTML,/lunes, 12/);
 assert.equal((s.el('zoom-week-list').innerHTML.match(/zoom-week-session/g)||[]).length,1);
 s.el('zoom-week-today').onclick();assert.equal(s.el('zoom-week-list').innerHTML,list);
 s.window.KJAZoom.reset();assert.equal(s.el('zoom-week').hidden,true);assert.equal(s.el('zoom-week-list').innerHTML,'');
});
test('semana usa lunes local, excluye eliminadas y no inventa recurrencias',()=>{
 const context=vm.createContext({Intl,Date,URL});vm.runInContext(model,context);const m=context.KJAZoomModel;
 const rows=[{...sample,type:8,occurrences:[
 {start_time:'2026-10-05T04:59:00Z'}, // domingo en Lima
 {start_time:'2026-10-05T05:00:00Z'},
 {start_time:'2026-10-05T05:00:00Z'},
 {start_time:'2026-10-06T13:00:00Z',status:'deleted'},
 {start_time:'invalid'}]}];
 assert.equal(m.weekSessions(rows,Date.parse('2026-10-05T05:00:00Z')).days.flatMap(d=>d.sessions).length,1);
 assert.equal(m.weekSessions(rows,Date.parse('2026-10-05T04:59:00Z')).days[6].sessions.length,1);
 assert.equal(m.weekSessions([{...sample,type:8,occurrences:[]}]).days.flatMap(d=>d.sessions).length,0);
});

test('acceso flotante abre modal y usa join incluso para administración',async()=>{
 const s=setup({admin:true});await s.load();
 await s.el('zoom-home-access').onclick();
 assert.equal(s.el('zoom-quick-dialog').open,true);
 assert.match(s.el('zoom-quick-list').innerHTML,/Unirme/);
 assert.equal(s.el('zoom-quick-list').innerHTML.includes('<script>'),false);
 await s.el('zoom-quick-list').listeners.click({target:{closest:()=>({dataset:{quickId:id}})}});
 assert.equal(s.invocations.at(-1).action,'join');
 s.el('zoom-quick-close').onclick();assert.equal(s.el('zoom-quick-dialog').open,false);
});
test('salir borra reuniones del modal y oculta acceso flotante',async()=>{
 const s=setup();await s.load();await s.el('zoom-home-access').onclick();
 s.window.KJAZoom.reset();
 assert.equal(s.el('zoom-quick-dialog').open,false);
 assert.equal(s.el('zoom-quick-list').innerHTML,'');
 assert.equal(s.el('zoom-home-access').hidden,true);
});

test('participante y líder conservan solo acceso flotante, Sistemas ve gestión',async()=>{
 for(const admin of [false,true]){
 const s=setup({admin});s.APP.identity.isLeader=!admin;
 s.window.KJAZoom.init();await s.load();
 assert.equal(s.el('nav-zoom').hidden,!admin);
 assert.equal(s.el('zoom-settings').hidden,!admin);
 if(!admin){assert.equal(s.el('zoom-home-access').hidden,false);await s.el('zoom-home-access').onclick();assert.match(s.el('zoom-quick-list').innerHTML,/Unirme/);}
 }
});
test('navegación directa a gestión Zoom rechaza participante y líder antes de pintar la vista',()=>{
 const dashboard=fs.readFileSync('assets/js/dashboard.js','utf8');
 const goView=dashboard.slice(dashboard.indexOf('function goView(view){'),dashboard.indexOf("document.querySelectorAll('[data-view]')",dashboard.indexOf('function goView(view){')));
 for(const admin of [false,true]){
 let painted=[],messages=[],loads=0;
 const APP={identity:{hasPersonal:!admin,isLeader:!admin,isSystem:admin},access:{rol:admin?'direccion':'visor',acceso_panel:admin}};
 const context=vm.createContext({APP,toast:text=>messages.push(text),paintShell:view=>painted.push(view),closeMenu(){},window:{KJAZoom:{load:()=>loads++}}});
 const panelPermite=dashboard.slice(dashboard.indexOf('function panelPermite('),dashboard.indexOf('async function openPortal('));
 vm.runInContext(panelPermite+goView+";goView('zoom');",context);
 assert.deepEqual(painted,admin?['zoom']:[]);assert.equal(loads,admin?1:0);assert.equal(messages.length,admin?0:1);
 }
});

test('iniciar gestión abre el SDK en el dashboard sin navegar ni pedir token de anfitrión',async()=>{
 const s=setup({admin:true});await s.load();
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'start'}})}});
 assert.deepEqual(s.opened,['embedded:'+id]);assert.equal(s.invocations.length,0);
});

test('copiar comparte solo enlace de participante y confirma tras escribir',async()=>{
 const copied=[];const s=setup({admin:true,clipboard:{writeText:async url=>copied.push(url)}});await s.load();
 assert.match(s.el('zoom-list').innerHTML,/Copiar enlace/);
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'copy'}})}});
 assert.deepEqual(copied,['https://zoom.us/j/97271980453']);assert.equal(s.invocations[0].action,'join');assert.deepEqual(s.opened,[]);
 assert.match(s.el('zoom-message').textContent,/Enlace copiado/);
});
test('si Safari bloquea portapapeles ofrece enlace seleccionable',async()=>{
 const s=setup({admin:true,clipboard:{writeText:async()=>{throw Error('NotAllowed');}}});await s.load();
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'copy'}})}});
 const field=s.el('zoom-list').querySelector('[data-share-id="'+id+'"]');
 assert.equal(field.hidden,false);assert.equal(field.value,'https://zoom.us/j/97271980453');
 assert.doesNotMatch(s.el('zoom-message').textContent,/Enlace copiado/);
});

test('WhatsApp prepares participant link without sending it or opening host access',async()=>{
 const s=setup({admin:true});await s.load();
 assert.match(s.el('zoom-list').innerHTML,/Compartir enlace por WhatsApp/);
 await s.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'whatsapp'}})}});
 assert.equal(s.invocations.length,1);assert.equal(s.invocations[0].action,'join');
 const target=new URL(s.opened[0]);assert.equal(target.origin,'https://wa.me');
 assert.equal(target.searchParams.get('text'),sample.topic+'\nhttps://zoom.us/j/97271980453');
 assert.match(s.el('zoom-message').textContent,/confirma el envío/);
});

test('WhatsApp rejects invalid links and clipboard fallback preserves dashboard',async()=>{
 const bad=setup({admin:true,invoke:async()=>({data:{ok:true,url:'https://evil.test/'}})});await bad.load();
 await bad.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'whatsapp'}})}});
 assert.deepEqual(bad.opened,['closed']);
 const copied=[];const blocked=setup({admin:true,clipboard:{writeText:async x=>copied.push(x)}});await blocked.load();blocked.window.open=()=>null;
 await blocked.el('zoom-list').listeners.click({target:{closest:()=>({dataset:{id,zoom:'whatsapp'}})}});
 assert.equal(copied.length,1);assert.deepEqual(blocked.opened,[]);
});

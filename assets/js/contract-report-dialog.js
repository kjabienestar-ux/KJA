/* Contratos: elegir alcance antes de generar el archivo desde el catálogo de Reportes. */
(function(root){
  'use strict';
  const $=id=>document.getElementById(id),dialog=$('cr-export-dialog'),m=root.KJAContractReport;
  if(!dialog||!m)return;
  const form=$('cr-export-form'),area=$('cr-export-area'),confirm=$('cr-export-confirm');
  let source=null,owner=null,generation=0,busy=false,trigger=null;
  const allowed=()=>APP.access?.acceso_panel&&APP.access.rol==='direccion'&&panelPermite('gestion')&&APP.view==='gestion'&&APP.adminSection==='reportes';
  const live=(ticket,uid)=>ticket===generation&&uid===APP.sessionUid&&allowed()&&dialog.open;
  function close(){
    generation++;source=null;owner=null;busy=false;
    if(dialog.open)dialog.close();
    const button=trigger;trigger=null;
    if(button?.isConnected&&!button.disabled)button.focus({preventScroll:true});
  }
  function selection(){
    if(!source||owner!==APP.sessionUid)return null;
    const byArea=form.elements['cr-scope'].value==='area';
    if(byArea&&!area.value)return null;
    try{return m.scope(source,byArea?area.value:'');}catch(_){return null;}
  }
  function update(){
    const byArea=form.elements['cr-scope'].value==='area',snapshot=selection();
    $('cr-area-wrap').hidden=!byArea;area.disabled=busy||!source||!byArea;
    for(const input of form.querySelectorAll('input[type="radio"]'))input.disabled=busy||!source;
    confirm.disabled=busy||!snapshot?.rows.length||!allowed();
    confirm.textContent=busy?'Generando…':'Generar PDF';
    $('cr-export-summary').textContent=source?(snapshot?`${snapshot.rows.length} colaboradores activos · ${snapshot.scopeLabel} · Corte ${m.date(snapshot.today)}`:'Selecciona un área para continuar.'):'Consultando colaboradores activos y fecha oficial…';
  }
  function error(message){$('cr-export-error').textContent=message;$('cr-export-error').hidden=false;}
  async function load(){
    const ticket=++generation,uid=APP.sessionUid;source=null;owner=null;busy=false;
    $('cr-export-error').hidden=true;$('cr-export-retry').hidden=true;update();
    try{
      const result=await db.rpc('dash_admin_equipo',{p_incluir_inactivos:false});
      if(!live(ticket,uid))return;
      if(result.error)throw Error('No se pudieron consultar los contratos. Comprueba la conexión y vuelve a intentarlo.');
      source=m.build(result.data);owner=uid;
      area.replaceChildren(new Option('Selecciona un área',''),...m.areas(source).map(a=>new Option(`${a.name} (${a.count})`,a.key)));
      if(!source.rows.length)$('cr-export-summary').textContent='No hay colaboradores activos para este reporte.';
    }catch(e){if(live(ticket,uid)){source=null;error(e.message||'No se pudo cargar el reporte.');$('cr-export-retry').hidden=false;}}
    finally{if(live(ticket,uid)){update();if(source&&!source.rows.length)$('cr-export-summary').textContent='No hay colaboradores activos para este reporte.';}}
  }
  async function open(button){
    if(!allowed()||dialog.open)return false;
    trigger=button;form.reset();source=null;owner=null;
    dialog.showModal();update();form.querySelector('input[value="all"]').focus();
    await load();return true;
  }
  async function download(){
    const snapshot=selection();
    if(busy||!allowed()||!snapshot?.rows.length||!dialog.open)return;
    const ticket=generation,uid=APP.sessionUid;busy=true;$('cr-export-error').hidden=true;update();
    try{
      await root.KJAContractPDF.load();
      if(!live(ticket,uid))return;
      const bytes=root.KJAContractPDF.build(snapshot);
      const blob=new Blob([bytes],{type:'application/pdf'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='kja-contratos-'+(snapshot.scopeLabel==='Todas las áreas'?'general':'por-area')+'-'+snapshot.today+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      close();
    }catch(_){if(live(ticket,uid))error('No se pudo generar el archivo. Vuelve a intentarlo.');}
    finally{if(live(ticket,uid)){busy=false;update();}}
  }
  form.onsubmit=e=>{e.preventDefault();void download();};
  form.onchange=()=>{$('cr-export-error').hidden=true;update();};
  $('cr-export-close').onclick=close;$('cr-export-cancel').onclick=close;$('cr-export-retry').onclick=load;
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(!dialog.open&&(source||trigger))close();});
  const invalidate=()=>{if(dialog.open&&(!allowed()||owner!==null&&owner!==APP.sessionUid))close();};
  new MutationObserver(invalidate).observe($('portal'),{attributes:true,attributeFilter:['data-view','data-admin-section','hidden']});
  root.KJAContractExport={open};
})(globalThis);

(() => {
  const table = 'dash_tareas_personales';
  const columns = 'id,titulo,descripcion,estado,creado_at,actualizado_at';
  const states = {
    por_hacer: {label:'Por hacer', target:'personal-tasks-todo'},
    en_curso: {label:'En curso', target:'personal-tasks-progress'},
    entregado: {label:'Entregado', target:'personal-tasks-done'}
  };
  const counters = {
    por_hacer:'personal-tasks-todo-count',
    en_curso:'personal-tasks-progress-count',
    entregado:'personal-tasks-done-count'
  };
  const state = {db:null,userId:'',items:[],request:0,editingId:null,saving:false};
  const localDemoClients = new Map();
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value??'').replace(/[&<>'"]/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'
  })[char]);

  function setFeedback(message='',error=false){
    const feedback=$('personal-tasks-feedback');
    feedback.textContent=message;
    feedback.setAttribute('role',error?'alert':'status');
    feedback.setAttribute('aria-live',error?'assertive':'polite');
    feedback.classList.toggle('is-error',error);
    $('personal-tasks-retry').hidden=!error;
  }

  function setFormError(message=''){
    const error=$('personal-task-form-error');
    error.textContent=message;
    error.hidden=!message;
  }

  function dateLabel(value){
    const date=new Date(value);
    if(!value||Number.isNaN(date.getTime()))return '';
    return new Intl.DateTimeFormat('es-PE',{
      day:'numeric',month:'short',year:'numeric',timeZone:'America/Lima'
    }).format(date);
  }

  function renderTask(task){
    const title=escapeHtml(task.titulo);
    const description=String(task.descripcion||'').trim();
    const descriptionHtml=description
      ? `<p class="personal-task-description">${escapeHtml(description)}</p>`
      : '';
    const created=dateLabel(task.creado_at);
    const options=Object.entries(states).map(([value,option])=>
      `<option value="${value}" ${value===task.estado?'selected':''}>${option.label}</option>`
    ).join('');
    return `<article class="personal-task-card" data-task-card="${escapeHtml(task.id)}">
      <div class="personal-task-card-top"><span class="personal-task-card-label">Tarea personal</span>${created?`<time datetime="${escapeHtml(task.creado_at)}">${escapeHtml(created)}</time>`:''}</div>
      <h3>${title}</h3>
      ${descriptionHtml}
      <label class="personal-task-status-label">Estado
        <select data-task-status data-task-id="${escapeHtml(task.id)}" aria-label="Estado de ${title}">
          ${options}
        </select>
      </label>
      <div class="personal-task-actions">
        <button type="button" data-task-action="edit" data-task-id="${escapeHtml(task.id)}" aria-label="Editar ${title}">Editar</button>
        <button type="button" data-task-action="delete" data-task-id="${escapeHtml(task.id)}" class="is-delete" aria-label="Eliminar ${title}">Eliminar</button>
      </div>
    </article>`;
  }

  function renderBoard(items){
    state.items=items;
    Object.entries(states).forEach(([status,config])=>{
      const matching=items.filter(item=>item.estado===status);
      $(counters[status]).textContent=String(matching.length);
      const list=$(config.target);
      list.innerHTML=matching.length
        ? matching.map(renderTask).join('')
        : '<p class="personal-task-empty">No hay tareas en esta columna.</p>';
    });
  }

  function isMissingTasksTable(error){
    return ['42P01','PGRST205','PGRST200'].includes(error?.code);
  }

  function localDemoEnabled(){
    return window.location.protocol==='http:'
      && ['localhost','127.0.0.1','::1','[::1]'].includes(window.location.hostname)
      && new URLSearchParams(window.location.search).get('demoTareas')!=='0';
  }

  function createLocalDemoClient(userId){
    const storageKey=`kja-demo-tasks:v1:${encodeURIComponent(userId)}`;
    const now=Date.now();
    const makeTask=(id,titulo,descripcion,estado,daysAgo)=>{
      const timestamp=new Date(now-daysAgo*86400000).toISOString();
      return {id,titulo,descripcion,estado,creado_at:timestamp,actualizado_at:timestamp};
    };
    const initialItems=()=>[
      makeTask(1,'Revisar pendientes de la semana','Ejemplo ficticio para probar el tablero.','por_hacer',0),
      makeTask(2,'Preparar resumen del equipo','Organizar los avances antes de la reunión.','en_curso',1),
      makeTask(3,'Compartir agenda de prueba','Tarea de demostración; no corresponde a una asignación real.','entregado',2)
    ];
    const readItems=()=>{
      const stored=window.localStorage.getItem(storageKey);
      if(stored===null){
        const items=initialItems();
        window.localStorage.setItem(storageKey,JSON.stringify(items));
        return items;
      }
      const items=JSON.parse(stored);
      if(!Array.isArray(items))throw new Error('Los datos locales de prueba no tienen un formato válido.');
      return items;
    };
    const saveItems=items=>window.localStorage.setItem(storageKey,JSON.stringify(items));

    return {
      from(name){
        if(name!==table)throw new Error('La simulación local solo admite tareas personales.');
        let operation='select',payload=null,filter=null,single=false,sortColumn=null,ascending=true;
        const query={
          select(){return query},
          order(column,options={}){sortColumn=column;ascending=options.ascending!==false;return query},
          insert(value){operation='insert';payload=value;return query},
          update(value){operation='update';payload=value;return query},
          delete(){operation='delete';return query},
          eq(column,value){if(column!=='id')throw new Error('Filtro local no admitido.');filter=String(value);return query},
          single(){single=true;return query},
          maybeSingle(){single=true;return query},
          then(resolve,reject){
            return Promise.resolve().then(()=>{
              const items=readItems();
              let data;
              if(operation==='insert'){
                const timestamp=new Date().toISOString();
                const nextId=items.reduce((max,item)=>Math.max(max,Number(item.id)||0),0)+1;
                data={id:nextId,...payload,creado_at:timestamp,actualizado_at:timestamp};
                items.unshift(data);
                saveItems(items);
              }else if(operation==='update'){
                data=items.find(item=>String(item.id)===filter)||null;
                if(data){
                  Object.assign(data,payload,{actualizado_at:new Date().toISOString()});
                  saveItems(items);
                }
              }else if(operation==='delete'){
                const index=items.findIndex(item=>String(item.id)===filter);
                data=index<0?null:items.splice(index,1)[0];
                if(data)saveItems(items);
              }else{
                data=items.slice();
                if(sortColumn)data.sort((a,b)=>(new Date(a[sortColumn])-new Date(b[sortColumn]))*(ascending?1:-1));
              }
              return {data:single?data:Array.isArray(data)?data:[data].filter(Boolean),error:null};
            }).then(resolve,reject);
          }
        };
        return query;
      }
    };
  }

  async function load(client,userId,{announce=true}={}){
    state.userId=String(userId||'');
    if(localDemoEnabled()){
      if(!localDemoClients.has(state.userId))localDemoClients.set(state.userId,createLocalDemoClient(state.userId));
      client=localDemoClients.get(state.userId);
      $('personal-tasks-demo-note').hidden=false;
    }else $('personal-tasks-demo-note').hidden=true;
    state.db=client;
    const request=++state.request;
    if(!client||!state.userId){
      renderBoard([]);
      setFeedback('No se pudo identificar la sesión para cargar tus tareas.',true);
      return false;
    }
    if(announce)setFeedback('Cargando tus tareas…');
    $('personal-tasks-board').setAttribute('aria-busy','true');
    try{
      const {data,error}=await client.from(table).select(columns).order('actualizado_at',{ascending:false});
      if(request!==state.request)return false;
      if(error){
        renderBoard([]);
        setFeedback(isMissingTasksTable(error)
          ? 'La sección aún no está habilitada en la base de datos. Aplica la migración supabase/dashboard_142_tareas_personales.sql y vuelve a intentarlo.'
          : `No se pudieron cargar tus tareas: ${error.message||'error de conexión'}. Intenta actualizar.`,
        true);
        return false;
      }
      if(!Array.isArray(data)){
        renderBoard([]);
        setFeedback('La respuesta de tareas no tiene el formato esperado. Actualiza la sección e inténtalo de nuevo.',true);
        return false;
      }
      renderBoard(data);
      if(announce)setFeedback(data.length?'':'Aún no tienes tareas. Si quieres, crea una para organizarte.');
      return true;
    }catch(error){
      if(request!==state.request)return false;
      renderBoard([]);
      setFeedback(`No se pudieron cargar tus tareas: ${error?.message||'error de conexión'}. Intenta actualizar.`,true);
      return false;
    }finally{
      if(request===state.request)$('personal-tasks-board').setAttribute('aria-busy','false');
    }
  }

  function setSaving(saving){
    state.saving=saving;
    ['personal-task-title','personal-task-description','personal-task-save','personal-task-close','personal-task-cancel']
      .forEach(id=>{if($(id))$(id).disabled=saving});
    $('personal-task-save').textContent=saving?'Guardando…':state.editingId?'Guardar cambios':'Guardar tarea';
  }

  function openEditor(task=null){
    state.editingId=task?String(task.id):null;
    $('personal-task-form').reset();
    $('personal-task-title').value=task?.titulo||'';
    $('personal-task-description').value=task?.descripcion||'';
    $('personal-task-dialog-title').textContent=task?'Editar tarea':'Nueva tarea';
    $('personal-task-save').textContent=task?'Guardar cambios':'Guardar tarea';
    setFormError();
    $('personal-task-dialog').showModal();
    $('personal-task-title').focus();
  }

  async function saveTask(event){
    event.preventDefault();
    if(state.saving||!state.db||!state.userId)return;
    const title=$('personal-task-title').value.trim();
    const description=$('personal-task-description').value.trim();
    const editing=state.editingId!==null;
    if(!title){
      setFormError('Escribe un nombre para la tarea.');
      $('personal-task-title').focus();
      return;
    }
    setSaving(true);
    setFormError();
    try{
      const query=editing
        ? state.db.from(table).update({titulo:title,descripcion:description}).eq('id',state.editingId).select(columns).maybeSingle()
        : state.db.from(table).insert({titulo:title,descripcion:description,estado:'por_hacer'}).select(columns).single();
      const {data,error}=await query;
      if(error)throw error;
      if(!data)throw new Error('La tarea ya no existe o no pertenece a tu lista.');
      $('personal-task-dialog').close();
      const refreshed=await load(state.db,state.userId,{announce:false});
      if(refreshed)setFeedback(editing?'Cambios guardados.':'Tarea creada.');
      else setFeedback('La tarea se guardó, pero no se pudo actualizar la lista. Pulsa Actualizar para volver a cargarla.',true);
    }catch(error){
      setFormError(`No se pudo guardar la tarea: ${error?.message||'error de conexión'}.`);
    }finally{
      setSaving(false);
    }
  }

  async function updateStatus(select){
    const id=select.dataset.taskId;
    const nextStatus=select.value;
    const previous=state.items.find(item=>String(item.id)===id);
    if(!previous||!states[nextStatus]||state.saving)return;
    select.disabled=true;
    try{
      const {data,error}=await state.db.from(table).update({estado:nextStatus})
        .eq('id',id).select('id').maybeSingle();
      if(error)throw error;
      if(!data)throw new Error('La tarea ya no existe o no pertenece a tu lista.');
      const refreshed=await load(state.db,state.userId,{announce:false});
      if(refreshed)setFeedback('Estado actualizado.');
      else setFeedback('El estado se guardó, pero no se pudo actualizar la lista. Pulsa Actualizar para volver a cargarla.',true);
    }catch(error){
      select.value=previous.estado;
      select.disabled=false;
      setFeedback(`No se pudo actualizar el estado: ${error?.message||'error de conexión'}.`,true);
    }
  }

  async function deleteTask(id){
    const task=state.items.find(item=>String(item.id)===id);
    if(!task||state.saving||!window.confirm(`¿Eliminar “${task.titulo}” de tu lista personal?`))return;
    try{
      const {data,error}=await state.db.from(table).delete().eq('id',id).select('id').maybeSingle();
      if(error)throw error;
      if(!data)throw new Error('La tarea ya no existe o no pertenece a tu lista.');
      const refreshed=await load(state.db,state.userId,{announce:false});
      if(refreshed)setFeedback('Tarea eliminada.');
      else setFeedback('La tarea se eliminó, pero no se pudo actualizar la lista. Pulsa Actualizar para volver a cargarla.',true);
    }catch(error){
      setFeedback(`No se pudo eliminar la tarea: ${error?.message||'error de conexión'}.`,true);
    }
  }

  $('personal-tasks-new').addEventListener('click',()=>openEditor());
  $('personal-tasks-retry').addEventListener('click',()=>void load(state.db,state.userId));
  $('personal-task-close').addEventListener('click',()=>$('personal-task-dialog').close());
  $('personal-task-cancel').addEventListener('click',()=>$('personal-task-dialog').close());
  $('personal-task-form').addEventListener('submit',saveTask);
  $('personal-task-dialog').addEventListener('close',()=>{
    if(state.saving)return;
    state.editingId=null;
    $('personal-task-form').reset();
    setFormError();
  });
  $('personal-tasks-board').addEventListener('click',event=>{
    const button=event.target.closest('[data-task-action]');
    if(!button)return;
    const item=state.items.find(task=>String(task.id)===button.dataset.taskId);
    if(!item)return;
    if(button.dataset.taskAction==='edit')openEditor(item);
    if(button.dataset.taskAction==='delete')void deleteTask(button.dataset.taskId);
  });
  $('personal-tasks-board').addEventListener('change',event=>{
    const select=event.target.closest('[data-task-status]');
    if(select)void updateStatus(select);
  });

  window.KJAPersonalTasks=Object.freeze({
    load,
    reset(){
      state.request++;
      state.db=null;
      state.userId='';
      state.items=[];
      state.editingId=null;
      renderBoard([]);
      setFeedback();
      $('personal-tasks-board').setAttribute('aria-busy','false');
      if($('personal-task-dialog').open)$('personal-task-dialog').close();
    }
  });
})();

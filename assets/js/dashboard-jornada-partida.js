(function(root){
  const steps=Object.freeze([
    {key:'entrada_1',label:'Entrada del primer turno',evidence:true},
    {key:'salida_1',label:'Salida del primer turno',evidence:false},
    {key:'entrada_2',label:'Entrada del segundo turno',evidence:false},
    {key:'salida_2',label:'Salida definitiva',evidence:true}
  ]);
  const clock=value=>{
    if(!value)return '—';
    const date=new Date(value);
    return Number.isNaN(date.getTime())?'—':new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
  };
  function schedule(data){
    return data?clock(data.entrada_1)+'–'+clock(data.salida_1)+' / '+clock(data.entrada_2)+'–'+clock(data.salida_2):'';
  }
  function render(container,data,{busy=false,onMark=()=>{}}={}){
    if(!container)return;
    container.replaceChildren();
    container.hidden=!data;
    if(!data)return;
    const doc=container.ownerDocument;
    const node=(tag,cls,text)=>{
      const el=doc.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;
    };
    const header=node('div','jp-head');
    header.append(node('strong','', 'Jornada partida'),node('span','jp-hours',Number(data.horas_programadas)+' h programadas'));
    container.append(header);
    const list=node('ol','jp-marks');
    for(const [index,step] of steps.entries()){
      const value=data[step.key+'_at'];
      const item=node('li','jp-step'+(value?' is-done':'')+(data.paso===step.key?' is-current':''));
      const indicator=node('span','jp-number',value?'✓':String(index+1));indicator.setAttribute('aria-hidden','true');
      const info=node('div','jp-info');
      info.append(node('b','',step.label),node('small','',step.evidence?'Con evidencia':'Sin foto'));
      const time=node('span','jp-time',clock(value||data[step.key]));
      time.setAttribute('aria-label',(value?'Marcada a las ':'Programada a las ')+clock(value||data[step.key]));
      item.append(indicator,info,time);list.append(item);
    }
    container.append(list);
    const mid=steps.find(s=>!s.evidence&&s.key===data.paso);
    if(mid){
      const copy=data.vencido?'Plazo de esta marcación vencido. Comunícate con Dirección.':
        (data.disponible?'Registra la hora oficial del servidor.':'Disponible de '+clock(data.desde)+' a '+clock(data.hasta)+' (Lima).');
      container.append(node('p','jp-status',copy));
      const button=node('button','jp-action',busy?'Registrando…':data.paso==='salida_1'?'Registrar salida del primer turno':'Registrar entrada del segundo turno');
      button.type='button';button.disabled=busy||!data.disponible;
      button.setAttribute('aria-busy',String(busy));
      button.addEventListener('click',()=>{if(!button.disabled)onMark(data.paso);});
      container.append(button);
    }else if(data.paso==='entrada_1'){
      container.append(node('p','jp-status','Usa el marcado de entrada habitual para iniciar tu primer turno.'));
    }else if(data.paso==='salida_2'){
      container.append(node('p','jp-status','Las marcas intermedias están completas. Presenta la evidencia de salida al finalizar.'));
    }else if(data.paso==='completa'){
      container.append(node('p','jp-status','Las cuatro marcaciones se encuentran registradas.'));
    }
  }
  root.KJAJornadaPartida=Object.freeze({render,schedule,clock});
})(typeof window==='undefined'?globalThis:window);

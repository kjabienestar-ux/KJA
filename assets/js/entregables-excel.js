/* Cumplimiento de entregables diarios (entrada, RPE, comparticiones de Facebook y salida) por área, colaborador y día. OOXML local. */
(function(g){
  'use strict';
  const x=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const col=n=>{let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  const weekday=d=>['DO','LU','MA','MI','JU','VI','SA'][new Date(d+'T12:00:00Z').getUTCDay()];
  const ddmmyyyy=d=>d.split('-').reverse().join('/');
  const add=(d,n)=>{const t=new Date(d+'T12:00:00Z');t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10)};
  const time=v=>v?new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(v)):'';
  const KEYS=['entrada','rpe','facebook','salida'];
  const NAMES={entrada:'Entrada',rpe:'RPE',facebook:'Facebook',salida:'Salida'};
  function dates(from,to){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw Error('Revisa las fechas del período.');
    const list=[];for(let d=from;d<=to;d=add(d,1)){list.push(d);if(list.length>93)throw Error('Elige un período de hasta 93 días.')}return list;
  }
  /* Estados por requisito: cumplido · tardanza (entrada registrada tarde, cuenta como cumplida) · pendiente · en_plazo · justificado · no_aplica.
     Une un día de dash_admin_cierres y dash_admin_control_diario con las filas de dash_reporte_facebook de esa fecha.
     Jornada exigible: misma regla que Seguimiento diario (sin justificación y con jornada aplicable). */
  function fromDay(date,close,control,facebook,today){
    const people=new Map();
    const ensure=(id,base)=>{const key=String(id);if(!people.has(key))people.set(key,{colaborador_id:id,...base});return people.get(key)};
    for(const p of close?.personas||[])ensure(p.id,{colaborador:p.nombre,area_id:p.area_id??null,area:p.area||'Sin área',labora:p.labora,cierre:p.cierre||null});
    for(const r of control?.filas||[]){
      const row=ensure(r.colaborador_id,{colaborador:r.colaborador,area_id:r.area_id??null,area:r.area||'Sin área',cierre:null});
      Object.assign(row,{labora:r.labora,entrada_at:r.entrada_at,salida_at:r.salida_at,entrada_estado:r.entrada_estado,cierre_estado:r.cierre_estado});
    }
    const fb=new Map((facebook||[]).filter(r=>r.fecha===date).map(r=>[String(r.id),r]));
    for(const r of fb.values())ensure(r.id,{colaborador:r.nombre,area_id:null,area:r.area||'Sin área',cierre:null,labora:false});
    const open=date>=today;
    const records=[];
    for(const row of people.values()){
      const c=row.cierre||{},closeState=c.estado||row.cierre_estado;
      const entradaAt=row.entrada_at??c.entrada_at??null,salidaAt=row.salida_at??c.salida_at??null;
      const justified=row.entrada_estado==='J'||c.justificado===true||closeState==='justificado';
      const work=!justified&&!!(c.aplica_jornada??(row.labora===true&&closeState!=='no_aplica'));
      const entrada=justified?{estado:'justificado'}:!work?{estado:'no_aplica'}:entradaAt?{estado:row.entrada_estado==='T'?'tardanza':'cumplido',hora:entradaAt,puntual:row.entrada_estado==='P'}:{estado:open?'en_plazo':'pendiente'};
      const rpeReq=(c.requisitos||[]).find(q=>q.tipo==='rpe');
      const rpe=!(work&&rpeReq&&c.requiere_rpe!==false&&!c.rpe_exento_presencial)?{estado:'no_aplica'}:rpeReq.completo?{estado:'cumplido'}:{estado:open?'en_plazo':'pendiente'};
      const exitEvidence=(c.requisitos||[]).some(q=>q.tipo==='salida'&&q.completo);
      const salida=!(work&&c.requiere_salida!==false&&entradaAt)?{estado:'no_aplica'}:salidaAt||exitEvidence?{estado:'cumplido',hora:salidaAt}:{estado:open?'en_plazo':'pendiente'};
      const f=fb.get(String(row.colaborador_id));
      const facebookState=!f?'no_aplica':f.estado==='con_evidencia'?'cumplido':f.estado==='en_plazo'?'en_plazo':['sin_evidencia','sin_horario'].includes(f.estado)?'pendiente':'no_aplica';
      const record={colaborador_id:row.colaborador_id,colaborador:row.colaborador||'Colaborador',area_id:row.area_id,area:row.area||'Sin área',fecha:date,entrada,rpe,facebook:{estado:facebookState,sinHorario:f?.estado==='sin_horario'},salida};
      if(KEYS.some(k=>!['no_aplica','justificado'].includes(record[k].estado)))records.push(record);
    }
    return records;
  }
  const counted=s=>['cumplido','tardanza','pendiente'].includes(s);
  const done=s=>s==='cumplido'||s==='tardanza';
  function totals(list){
    const t={personas:new Set(list.map(r=>String(r.colaborador_id))).size,dias:list.length,tardanzas:0,esperados:0,cumplidos:0};
    for(const k of KEYS){const e=list.filter(r=>counted(r[k].estado)).length,c=list.filter(r=>done(r[k].estado)).length;t[k]={esperados:e,cumplidos:c,pct:e?c/e:null};t.esperados+=e;t.cumplidos+=c}
    t.tardanzas=list.filter(r=>r.entrada.estado==='tardanza').length;t.pendientes=t.esperados-t.cumplidos;t.pct=t.esperados?t.cumplidos/t.esperados:null;
    return t;
  }
  // Estilos: 0 base · 1 título · 2 encabezado · 3 resumen · 4 verde · 5 ámbar · 6 rojo · 7 neutro · 8 texto izquierda
  // 9 número · 10 total · 11 total izquierda · 12 % verde · 13 % ámbar · 14 % rojo · 15 % simple · 16 % total.
  const S={base:0,title:1,head:2,summary:3,green:4,amber:5,red:6,neutral:7,left:8,num:9,total:10,totalLeft:11,pGreen:12,pAmber:13,pRed:14,pct:15,pTotal:16};
  function styles(){
    const colors=['FFFFFF','315E48','F5F6F2','DFF1E5','FFF0CF','FAE0DF','EDF0ED'];
    const fills='<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('');
    const fonts=[['',11,'304538'],['<b/>',22,'A24D34'],['<b/>',11,'FFFFFF'],['<b/>',11,'304538']].map(([b,sz,c])=>'<font>'+b+'<sz val="'+sz+'"/><color rgb="FF'+c+'"/><name val="Calibri"/></font>').join('');
    const xfs=[[0,0,0,0,'center'],[0,1,0,0,'center'],[0,2,3,1,'center'],[0,0,4,1,'center'],[0,0,5,1,'center'],[0,0,6,1,'center'],[0,0,7,1,'center'],[0,0,8,1,'center'],[0,0,0,1,'left'],[0,0,0,1,'center'],[0,3,4,1,'center'],[0,3,4,1,'left'],[9,0,5,1,'center'],[9,0,6,1,'center'],[9,0,7,1,'center'],[9,0,0,1,'center'],[9,3,4,1,'center']];
    return '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4">'+fonts+'</fonts><fills count="'+(colors.length+2)+'">'+fills+'</fills><borders count="2"><border/><border><left style="thin"><color rgb="FFD6DFD8"/></left><right style="thin"><color rgb="FFD6DFD8"/></right><top style="thin"><color rgb="FFD6DFD8"/></top><bottom style="thin"><color rgb="FFD6DFD8"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+xfs.length+'">'+xfs.map(([fmt,f,fill,b,h])=>'<xf numFmtId="'+fmt+'" fontId="'+f+'" fillId="'+fill+'" borderId="'+b+'" xfId="0" applyNumberFormat="1" applyAlignment="1" applyFill="1" applyFont="1" applyBorder="1"><alignment horizontal="'+h+'" vertical="center" wrapText="1"'+(h==='left'?' indent="1"':'')+'/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  // Celdas: texto en línea, números reales (ordenables en Excel) u objeto {name,sub} en dos líneas.
  function writer(){
    const rows=[];let n=0;
    const cell=(ref,[v,s])=>{
      if(typeof v==='number'&&Number.isFinite(v))return '<c r="'+ref+'" s="'+s+'"><v>'+v+'</v></c>';
      if(v&&typeof v==='object')return '<c r="'+ref+'" s="'+s+'" t="inlineStr"><is><r><rPr><b/><sz val="11"/><color rgb="FF304538"/><rFont val="Calibri"/></rPr><t xml:space="preserve">'+x(v.name)+'\n</t></r><r><rPr><sz val="10"/><color rgb="FF7A857D"/><rFont val="Calibri"/></rPr><t xml:space="preserve">'+x(v.sub)+'</t></r></is></c>';
      return '<c r="'+ref+'" s="'+s+'" t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>';
    };
    return {rows,get n(){return n},row(values,style=0,height=25){n++;rows.push('<row r="'+n+'" ht="'+height+'" customHeight="1">'+values.map((v,i)=>cell(col(i+1)+n,Array.isArray(v)?v:[v,style])).join('')+'</row>')}};
  }
  const pctStyle=v=>v==null?S.num:v>=0.9?S.pGreen:v>=0.7?S.pAmber:S.pRed;
  const pct=v=>v==null?['—',S.num]:[Math.round(v*1000)/1000,pctStyle(v)];
  const pctTotal=v=>[v==null?'—':Math.round(v*1000)/1000,S.pTotal];
  // Texto y color de cada requisito en la hoja Detalle.
  function cellFor(key,item){
    const s=item.estado,h=time(item.hora);
    if(s==='no_aplica')return ['—',S.num];
    if(s==='justificado')return ['Justificada',S.neutral];
    if(s==='en_plazo')return ['En plazo',S.neutral];
    if(s==='tardanza')return ['Tardanza'+(h?' · '+h:''),S.amber];
    if(s==='pendiente')return [key==='entrada'?'Sin entrada':key==='salida'?'Sin salida':item.sinHorario?'Sin horario':'Pendiente',S.red];
    return [key==='entrada'?(item.puntual?'Puntual':'Registrada')+(h?' · '+h:''):key==='salida'?(h?'Registrada · '+h:'Con evidencia'):key==='rpe'?'Entregado':'Cumplido',S.green];
  }
  function sheet(name,{days,meta,all,headers,widths,legend,body}){
    const w=writer(),row=w.row,merged=[],last=col(headers.length),t=totals(all);
    row(['KJA · Cumplimiento de entregables',...Array(headers.length-1).fill('')],S.title,42);
    row([days[0]+' '+weekday(days[0])+(days.length>1?' al '+days.at(-1)+' '+weekday(days.at(-1)):'')+' · '+meta.scope]);
    row(['Generado: '+meta.updated+' · Hora de Lima'+(days.includes(meta.today)?' · PROVISIONAL: incluye hoy':'')]);
    row([],0,12);
    row(['Colaboradores: '+t.personas+' · Entregables esperados: '+t.esperados+' · Cumplidos: '+t.cumplidos+' · Pendientes: '+t.pendientes+' · Tardanzas: '+t.tardanzas+' · Cumplimiento: '+(t.pct==null?'—':Math.round(t.pct*100)+' %'),...Array(headers.length-1).fill('')],S.summary,30);
    row([],0,10);
    const values=Array(headers.length).fill(''),legendRow=w.n+1;
    let cursor=0;
    legend.forEach((item,i)=>{const start=item[2]?cursor:Math.floor(i*headers.length/legend.length),end=item[2]?cursor+item[2]-1:Math.floor((i+1)*headers.length/legend.length)-1;cursor=end+1;values[start]=[item[0],item[1]];for(let j=start+1;j<=end;j++)values[j]=['',item[1]];if(end>start)merged.push(col(start+1)+legendRow+':'+col(end+1)+legendRow)});
    row(values,0,32);row([],0,14);row(headers,S.head,34);
    body(row);
    row([],0,14);
    row(['Entrada: cumple si se registró (la tardanza se cuenta aparte). RPE y salida según los requisitos del cierre; la salida solo se exige si hubo entrada. Facebook usa la regla del reporte de Comparticiones.'],0,30);
    row(['No se cuentan días justificados, sin jornada ni lo que sigue en plazo (hoy). Cumplimiento = entregables cumplidos ÷ entregables esperados.'],0,30);
    const merges=[...[1,2,3,5,w.n-1,w.n].map(i=>'A'+i+':'+last+i),...merged];
    const xml='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0"></sheetView></sheetViews><cols>'+widths.map((v,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+v+'" customWidth="1"/>').join('')+'</cols><sheetData>'+w.rows.join('')+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="0" fitToHeight="0"/></worksheet>';
    return {name,xml,repeat:9,last:last+w.n};
  }
  /* days: fechas ISO del período. records: salida de fromDay. meta: {scope,updated,today,onlyPending}; onlyPending solo acota la hoja Detalle. */
  function build(days,records,meta){
    const all=records.map(r=>({...r,area:r.area||'Sin área'}));
    if(!all.length)throw Object.assign(Error('No hay entregables exigibles en el período y los filtros elegidos.'),{code:'EMPTY'});
    const base={days,meta,all};
    const legendPct=[['≥ 90 % · cumple',S.green],['70 – 89 % · en riesgo',S.amber],['< 70 % · bajo',S.red]];
    const areas=new Map();for(const r of all){if(!areas.has(r.area))areas.set(r.area,[]);areas.get(r.area).push(r)}
    const byArea=sheet('Por área',{...base,headers:['Área','Personas','Entrada','Tardanzas','RPE','Facebook','Salida','Total','Pendientes'],widths:[30,11,13,12,13,13,13,13,13],legend:legendPct,body(row){
      const list=[...areas].map(([area,rs])=>[area,totals(rs)]).sort((a,b)=>(a[1].pct??2)-(b[1].pct??2)||a[0].localeCompare(b[0],'es'));
      for(const [area,t] of list)row([[area,S.left],t.personas,pct(t.entrada.pct),t.tardanzas,pct(t.rpe.pct),pct(t.facebook.pct),pct(t.salida.pct),pct(t.pct),t.pendientes],S.num,30);
      const t=totals(all);
      row([['Total',S.totalLeft],t.personas,pctTotal(t.entrada.pct),t.tardanzas,pctTotal(t.rpe.pct),pctTotal(t.facebook.pct),pctTotal(t.salida.pct),pctTotal(t.pct),t.pendientes],S.total,30);
    }});
    const byPerson=sheet('Por colaborador',{...base,headers:['Colaborador / Área','Días','Entrada','Tardanzas','RPE','Facebook','Salida','Total','Pendientes','Último pendiente'],widths:[34,9,12,12,12,12,12,12,12,30],legend:legendPct,body(row){
      let previous=null;
      for(const area of [...areas.keys()].sort((a,b)=>a.localeCompare(b,'es'))){
        const people=new Map();for(const r of areas.get(area)){const id=String(r.colaborador_id);if(!people.has(id))people.set(id,[]);people.get(id).push(r)}
        const list=[...people.values()].map(rs=>[rs,totals(rs)]).sort((a,b)=>(a[1].pct??2)-(b[1].pct??2)||String(a[0][0].colaborador).localeCompare(String(b[0][0].colaborador),'es'));
        if(previous!==null)row([],0,12);previous=area;
        for(const [rs,t] of list){
          const lastMiss=[...rs].sort((a,b)=>b.fecha.localeCompare(a.fecha)).find(r=>KEYS.some(k=>r[k].estado==='pendiente'));
          const missing=lastMiss?KEYS.filter(k=>lastMiss[k].estado==='pendiente').map(k=>NAMES[k]).join(', '):'';
          row([[{name:rs[0].colaborador,sub:area},S.left],t.dias,pct(t.entrada.pct),t.tardanzas,pct(t.rpe.pct),pct(t.facebook.pct),pct(t.salida.pct),pct(t.pct),t.pendientes,[lastMiss?ddmmyyyy(lastMiss.fecha).slice(0,5)+' · '+missing:'—',S.left]],S.num,42);
        }
      }
    }});
    const detail=sheet('Detalle',{...base,headers:['Fecha','Colaborador / Área','Entrada','RPE','Facebook','Salida','Pendientes'],widths:[14,34,18,14,14,18,12],legend:[['Cumplido',S.green,2],['Tardanza',S.amber,1],['Pendiente',S.red,1],['En plazo / Justificada',S.neutral,2],['— No aplica',S.num,1]],body(row){
      const list=all.filter(r=>!meta.onlyPending||KEYS.some(k=>r[k].estado==='pendiente')).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.area.localeCompare(b.area,'es')||String(a.colaborador).localeCompare(String(b.colaborador),'es'));
      if(!list.length)row(['Sin días con entregables pendientes en el período.',...Array(6).fill('')],S.num,30);
      for(const r of list)row([ddmmyyyy(r.fecha)+'\n'+weekday(r.fecha),[{name:r.colaborador,sub:r.area},S.left],...KEYS.map(k=>cellFor(k,r[k])),KEYS.filter(k=>r[k].estado==='pendiente').length],S.num,34);
    }});
    return g.KJAFacebookExcel.buildWorkbook([byArea,byPerson,detail],styles());
  }
  g.KJAEntregablesExcel={build,fromDay,dates,totals};
})(typeof window==='undefined'?globalThis:window);

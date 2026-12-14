/* Reporte de contratos: una fotografía del resumen oficial, sin recalcular asistencia. */
(function(root){
  'use strict';
  const day=86400000;
  function iso(value){
    const s=String(value||'').slice(0,10),t=Date.parse(s+'T00:00:00Z');
    return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?s:null;
  }
  const delta=(a,b)=>(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/day;
  const num=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
  const clamp=v=>Math.max(0,Math.min(1,v));
  const date=v=>v?String(v).split('-').reverse().join('/'):'Sin fecha';
  const hours=v=>v===null?'Sin dato':new Intl.NumberFormat('es-PE',{maximumFractionDigits:2}).format(v)+' h';
  const percent=v=>v===null?'Sin datos':new Intl.NumberFormat('es-PE',{style:'percent',maximumFractionDigits:0}).format(v);
  function track(data,label){
    const meta=num(data?.meta),done=num(data?.cumplidas),valid=meta!==null&&meta>0&&done!==null&&done>=0;
    return {label,meta,done,remaining:valid?Math.max(0,meta-done):null,progress:valid?clamp(done/meta):null,
      complete:valid&&done>=meta,estimate:iso(data?.fecha_fin_estimada),weekly:num(data?.semana_horas),credited:num(data?.horas_no_laborables)};
  }
  function person(p,today){
    const r=p.resumen||{},mixed=p.tipo_vinculo==='ambos',pending=!!(p.contrato_pendiente||r.pendiente);
    const start=iso(p.contrato_inicio),end=iso(p.contrato_fin_referencia),validDates=!!(start&&end&&end>=start);
    const days=end?delta(end,today):null;
    const contractProgress=validDates?clamp((delta(today,start)+1)/(delta(end,start)+1)):null;
    const tracks=[track(r,mixed?'Prácticas':p.tipo_vinculo==='voluntariado'?'Voluntariado':'Prácticas')];
    if(mixed)tracks.push(track(r.voluntariado,'Voluntariado'));
    const validHours=!pending&&tracks.every(t=>t.progress!==null);
    const meta=validHours?tracks.reduce((s,t)=>s+t.meta,0):null;
    const done=tracks.every(t=>t.done!==null)?tracks.reduce((s,t)=>s+t.done,0):null;
    const remaining=validHours?tracks.reduce((s,t)=>s+t.remaining,0):null;
    // El exceso de una etapa no compensa horas pendientes de la otra.
    const applied=validHours?tracks.reduce((s,t)=>s+Math.min(t.done,t.meta),0):null;
    const hoursProgress=validHours?applied/meta:null;
    const complete=validHours&&tracks.every(t=>t.complete);
    const estimate=validHours&&!complete&&tracks.every(t=>t.complete||t.estimate)?tracks.filter(t=>!t.complete).map(t=>t.estimate).sort().at(-1):null;
    const issues=[];
    if(pending)issues.push('Contrato por confirmar');
    if(!start)issues.push('Falta inicio de contrato');
    if(!end)issues.push('Falta fin de contrato');
    if(start&&end&&end<start)issues.push('Fechas de contrato inválidas');
    if(!tracks.every(t=>t.meta>0))issues.push('Falta meta de horas');
    if(!tracks.every(t=>t.done!==null))issues.push('Horas cumplidas sin información');
    if(validHours&&!complete&&!estimate)issues.push('Revisa la jornada para estimar el término');
    if(estimate&&end&&estimate>end)issues.push('Las horas se completarían después del contrato');
    const status=!validDates?'Revisar fechas':days<0?'Fecha vencida':days===0?'Finaliza hoy':days<=7?'En los próximos 7 días':days<=30?'En los próximos 30 días':'En plazo';
    return {id:p.id,name:String(p.nombre||'Sin nombre'),area:String(p.area||'Sin área'),areaKey:p.area_id!=null?'id:'+p.area_id:'name:'+String(p.area||'Sin área'),link:({practicas:'Practicante',voluntariado:'Voluntariado',ambos:'Prácticas + voluntariado'})[p.tipo_vinculo]||'Sin vínculo definido',
      start,end,days,validDates,contractProgress,tracks,pending,meta,done,applied,remaining,hoursProgress,complete,estimate,issues,status,
      tone:!validDates?'review':days<0?'overdue':days<=30?'soon':'normal'};
  }
  function build(data){
    const today=iso(data?.hoy);
    if(!data?.ok||!today||!Array.isArray(data.personas))throw Error('No se recibió un reporte válido con la fecha oficial del servidor.');
    const rows=data.personas.filter(p=>p.activo===true).map(p=>person(p,today)).sort((a,b)=>(a.end||'9999-12-31').localeCompare(b.end||'9999-12-31')||a.name.localeCompare(b.name,'es'));
    return {today,rows,scopeLabel:'Todas las áreas',counts:counts(rows)};
  }
  const counts=rows=>({active:rows.length,overdue:rows.filter(r=>r.validDates&&r.days<0).length,soon:rows.filter(r=>r.validDates&&r.days>=0&&r.days<=30).length,review:rows.filter(r=>r.issues.length).length});
  function areas(report){
    const groups=new Map();
    for(const r of report.rows){if(!groups.has(r.areaKey))groups.set(r.areaKey,{key:r.areaKey,name:r.area,count:0});groups.get(r.areaKey).count++;}
    return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));
  }
  function scope(report,key=''){
    if(!key)return {...report,scopeLabel:'Todas las áreas',counts:counts(report.rows)};
    const area=areas(report).find(a=>a.key===key);
    if(!area)throw Error('Selecciona un área disponible.');
    const rows=report.rows.filter(r=>r.areaKey===key);
    return {...report,rows,scopeLabel:area.name,counts:counts(rows)};
  }
  const timing=r=>!r.validDates?'Revisar fechas':r.days<0?`Venció hace ${-r.days} día${r.days===-1?'':'s'}`:r.days===0?'Finaliza hoy':`Faltan ${r.days} día${r.days===1?'':'s'}`;
  const projection=r=>r.pending?'Contrato por confirmar':r.complete?'Meta de horas alcanzada':r.estimate?date(r.estimate):'Sin estimación';
  const detail=t=>`${t.label}: ${hours(t.done)} / ${hours(t.meta)}${t.remaining!==null?' · faltan '+hours(t.remaining):''}`;
  const method='Tiempo contractual: días transcurridos / días del contrato, incluidos inicio y fin. Horas: resumen oficial, con horas previas y créditos aplicables. El exceso de una etapa no compensa horas pendientes de otra.';
  const caveat='El término por horas es una proyección del servidor según la jornada; puede variar. Alcanzar horas o vencer la fecha no produce una baja automática.';
  root.KJAContractReport={build,areas,scope,date,hours,percent,timing,projection,detail,method,caveat};
})(globalThis);

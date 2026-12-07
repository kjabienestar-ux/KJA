/* Excel de asistencia con la estética de Comparticiones de Facebook (usado por UTP Lima Centro · presencial):
   banda de título, indicadores, tablas con filtros y filas alternadas, barra de asistencia y nivel con color.
   Recibe el mismo paquete que KJAAttendanceExcelLayout (collectAttendanceReport + KJAAttendanceReport.build). */
(function(root){
  'use strict';
  const x=v=>String(v??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  const col=n=>{let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
  const serial=date=>Date.parse(String(date).slice(0,10)+'T00:00:00Z')/86400000+25569;
  const plainDate=date=>String(date).slice(0,10).split('-').reverse().join('/');
  const validDate=v=>/^\d{4}-\d{2}-\d{2}/.test(String(v||''))&&Number.isFinite(Date.parse(String(v).slice(0,10)));
  const updatedFormat=new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
  const WEEK=['DO','LU','MA','MI','JU','VI','SA'];
  const DAYS=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];
  const peopleLabel=n=>`${n} ${n===1?'colaborador':'colaboradores'}`;

  // Paleta de Comparticiones de Facebook.
  const ink='36241E',muted='654E43',accent='803828',cream='F8F1E9',line='E4D7CD',banner='543329',alt='FCF9F5',soft='EFE6DC';
  const green='1D6042',greenBg='E8F3EB',red='902D32',redBg='FAEBE8',amber='754A22',amberBg='FDEDD0';
  const font=(size,color,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/></font>`;
  const fill=color=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  // Fuentes: 0 cuerpo · 1 título · 2 nota · 3 encabezado · 4 negrita · 5 verde · 6 rojo · 7 KPI · 8 KPI verde · 9 KPI rojo · 10 ámbar · 11 KPI ámbar · 12 atenuado · 13 cuerpo 10
  const fonts=[font(11,ink),font(21,'FFFFFF',true),font(10,muted),font(10,'FFFFFF',true),font(11,ink,true),font(10,green,true),font(10,red,true),font(18,ink,true),font(18,green,true),font(18,red,true),font(10,amber,true),font(18,amber,true),font(9,muted),font(10,ink)];
  // Rellenos: 2 blanco · 3 alterna · 4 acento · 5 crema · 6 verde · 7 rojo · 8 ámbar · 9 banda · 10 suave
  const fills=['<fill><patternFill patternType="none"/></fill>','<fill><patternFill patternType="gray125"/></fill>',...['FFFFFF',alt,accent,cream,greenBg,redBg,amberBg,banner,soft].map(fill)];
  const borders=['<border><left/><right/><top/><bottom/><diagonal/></border>',`<border><left/><right/><top/><bottom style="thin"><color rgb="FF${line}"/></bottom><diagonal/></border>`];
  const formats=[[164,'0.0%'],[165,'[$-es-PE]ddd dd/mm/yyyy'],[166,'dd/mm/yyyy'],[167,'0.0" h"']];
  // fuente, relleno, borde, formato, alineación, sangría
  const specs={
    plain:[0,0,0], identity:[0,2,1,0,'left',1], identityAlt:[0,3,1,0,'left',1],
    number:[0,2,1,0,'center'], numberAlt:[0,3,1,0,'center'], text:[0,2,1,0,'left',1], textAlt:[0,3,1,0,'left',1],
    date:[0,2,1,166,'center'], dateAlt:[0,3,1,166,'center'], day:[4,2,1,165,'left',1], dayAlt:[4,3,1,165,'left',1],
    hours:[0,2,1,167,'center'], hoursAlt:[0,3,1,167,'center'], pct:[4,2,1,164,'center'], pctAlt:[4,3,1,164,'center'],
    banner:[1,9,0,0,'left',1], context:[4,5,0,0,'left',1], note:[2,0,0,0,'left',1], warning:[10,8,0,0,'left',1],
    head:[3,4,0,0,'center'], headLeft:[3,4,0,0,'left',1],
    kpi:[2,5,0,0,'center'], kpiNumber:[7,5,0,0,'center'], kpiPct:[7,5,0,164,'center'], kpiHours:[7,5,0,167,'center'],
    kpiGreenLabel:[5,6,0,0,'center'], kpiGreen:[8,6,0,0,'center'], kpiRedLabel:[6,7,0,0,'center'], kpiRed:[9,7,0,0,'center'], kpiAmberLabel:[10,8,0,0,'center'], kpiAmber:[11,8,0,0,'center'],
    total:[4,5,1,0,'center'], totalLeft:[4,5,1,0,'left',1], totalPct:[4,5,1,164,'center'], totalHours:[4,5,1,167,'center'],
    codeP:[5,6,1,0,'center'], codeT:[10,8,1,0,'center'], codeF:[6,7,1,0,'center'], codeJ:[4,10,1,0,'center'], codeMuted:[12,2,1,0,'center'], codeMutedAlt:[12,3,1,0,'center'],
    modePresencial:[5,6,1,0,'center'], modeVirtual:[13,5,1,0,'center'], modeOpcional:[10,8,1,0,'center'], modeOff:[12,3,1,0,'center']
  };
  const styleIds=Object.fromEntries(Object.keys(specs).map((name,i)=>[name,i]));
  const signals=[[green,greenBg],[red,redBg],[amber,amberBg]];
  const styles=`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formats.length}">${formats.map(([id,code])=>`<numFmt numFmtId="${id}" formatCode="${x(code)}"/>`).join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${Object.keys(specs).length}">${Object.values(specs).map(([f,b,br,n=0,align='left',indent=0])=>`<xf numFmtId="${n}" fontId="${f}" fillId="${b}" borderId="${br}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"${indent?` indent="${indent}"`:''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${signals.length}">${signals.map(([color,bg])=>`<dxf><font><b/><color rgb="FF${color}"/></font><fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/><bgColor rgb="FF${bg}"/></patternFill></fill></dxf>`).join('')}</dxfs></styleSheet>`;

  function cell(ref,value,style,formula){
    const stacked=value&&typeof value==='object';
    const numeric=typeof value==='number'&&Number.isFinite(value);
    const type=numeric?'':formula?' t="str"':' t="inlineStr"';
    const content=numeric||formula?`<v>${x(value)}</v>`:stacked?`<is><r><rPr><b/><sz val="11"/><color rgb="FF${ink}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${x(value.primary)}\n</t></r><r><rPr><sz val="10"/><color rgb="FF${muted}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${x(value.secondary)}</t></r></is>`:`<is><t xml:space="preserve">${x(value)}</t></is>`;
    return `<c r="${ref}" s="${styleIds[style]}"${type}>${formula?`<f>${x(formula)}</f>`:''}${content}</c>`;
  }
  function page(widths,footer){
    const rows=[],merges=[],rules=[],last=col(widths.length);
    function row(n,cells,height=23){rows.push(`<row r="${n}" ht="${height}" customHeight="1">${cells.map((c,i)=>cell(col(i+1)+n,...c)).join('')}</row>`);}
    function band(n,start,end,value,style,height){
      if(end>start)merges.push(`${col(start)}${n}:${col(end)}${n}`);
      rows.push(`<row r="${n}" ht="${height}" customHeight="1">${Array.from({length:end-start+1},(_,i)=>cell(col(start+i)+n,i?'':value,style)).join('')}</row>`);
    }
    function output(name,lastRow,{freeze=0,freezeCol=0,filter='',tab=accent}={}){
      const pane=freezeCol&&freeze?'bottomRight':freezeCol?'topRight':'bottomLeft',first=`${col(freezeCol+1)}${freeze+1}`;
      const view=freeze||freezeCol?`<pane ${freezeCol?`xSplit="${freezeCol}" `:''}${freeze?`ySplit="${freeze}" `:''}topLeftCell="${first}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${first}" sqref="${first}"/>`:'';
      const xml=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF${tab}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${lastRow}"/><sheetViews><sheetView showGridLines="0" showRowColHeaders="1" zoomScale="100" workbookViewId="0">${view}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="23"/><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${filter?`<autoFilter ref="${filter}"/>`:''}${merges.length?`<mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`:''}${rules.join('')}<printOptions horizontalCentered="1"/><pageMargins left="0.32" right="0.32" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;LKJA · ${x(footer)}&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
      return {name,xml,last:`${last}${lastRow}`,repeat:Math.max(1,freeze),repeatThroughColumn:freezeCol?col(freezeCol):''};
    }
    return {row,band,output,rules,merge:ref=>merges.push(ref)};
  }
  // Banda de título, contexto y estado del período, como en Comparticiones de Facebook.
  function heading(sheet,width,title,meta,extra='',{context,status}={}){
    sheet.band(1,1,width,title,'banner',37);
    sheet.band(2,1,width,`${context||`${plainDate(meta.from)} al ${plainDate(meta.to)}`}  ·  ${meta.scope}  ·  Actualizado ${meta.updated} (Lima)`,'context',25);
    sheet.band(3,1,width,status||(meta.provisional?'PROVISIONAL · Incluye hoy: los días en curso pueden cambiar.':'PERÍODO CERRADO'),!status&&meta.provisional?'warning':'note',22);
    if(extra)sheet.band(4,1,width,extra,'note',24);
  }
  const zebra=(name,i)=>i%2?`${name}Alt`:name;
  const headers=(labels,left=[])=>labels.map((v,i)=>[v,left.includes(i)?'headLeft':'head']);
  const identity=(r,i)=>[{primary:r.person.nombre||'Colaborador',secondary:r.person.area||'Sin área'},zebra('identity',i)];
  // Líneas que ocupa un texto al ajustarse por palabras (Excel no corta palabras al ajustar).
  const wrapLines=(text,max)=>{let lines=1,length=0;for(const word of String(text||'').split(/\s+/).filter(Boolean)){if(length&&length+1+word.length>max){lines++;length=word.length;}else length+=(length?1:0)+word.length;}return lines;};
  // Alto de la casilla nombre (negrita 11) + área (10) para un ancho de columna dado, con margen.
  const identityHeight=(r,width=40)=>14+15*wrapLines(r.person.nombre||'Colaborador',Math.floor((width-3)*0.85))+13*wrapLines(r.person.area||'Sin área',Math.floor(width-3));
  const level='IF({n}=0,"Sin evaluar",IF({p}>=0.9,"Excelente",IF({p}>=0.75,"Regular","Bajo")))';
  const levelFormula=(n,p)=>level.replace('{n}',n).replaceAll('{p}',p);
  const levelValue=(n,p)=>!n?'Sin evaluar':p>=0.9?'Excelente':p>=0.75?'Regular':'Bajo';
  const statusColors=[['Excelente',0],['Regular',2],['Bajo',1]];
  function statusRules(sheet,range,priority=1){
    sheet.rules.push(`<conditionalFormatting sqref="${range}">${statusColors.map(([value,id],i)=>`<cfRule type="cellIs" dxfId="${id}" priority="${i+priority}" operator="equal"><formula>"${value}"</formula></cfRule>`).join('')}</conditionalFormatting>`);
  }
  // Códigos diarios: P, T y F con color; el resto atenuado.
  const CODES={puntuales:['P','codeP','Puntual'],tardanzas:['T','codeT','Tardanza'],faltas:['F','codeF','Falta'],justificados:['J','codeJ','Justificado'],dias_libres:['DL','codeMuted','Día libre'],pendientes:['PD','codeMuted','Pendiente'],en_curso:['PD','codeMuted','En curso'],no_gestiona:['NG','codeMuted','No gestiona'],no_laborables:['—','codeMuted','No laborable'],sin_datos:['SD','codeMuted','Sin datos']};
  const code=key=>CODES[key]||CODES.sin_datos;
  const codeStyle=(key,i)=>{const s=code(key)[1];return s==='codeMuted'?zebra('codeMuted',i):s;};
  const counted=d=>['puntuales','tardanzas','justificados'].includes(d.key)&&!['incompleta','en_curso'].includes(d.sourceDay?.cierre_estado)&&d.sourceDay?.horas!=null&&Number.isFinite(Number(d.sourceDay.horas));
  function metrics(r){
    const by=key=>r.days.filter(d=>d.key===key).length;
    const hours=r.days.filter(counted).reduce((sum,d)=>sum+Number(d.sourceDay.horas),0);
    const p=r.totals?.puntuales??by('puntuales'),t=r.totals?.tardanzas??by('tardanzas'),f=r.totals?.faltas??by('faltas');
    return {p,t,f,j:by('justificados'),hours,sd:by('sin_datos'),pd:by('pendientes')+by('en_curso'),incompletas:r.totals?.incompletas||0};
  }
  function observations(r,m){
    const notes=[];
    if(r.note)notes.push(r.note);
    if(r.person.activo===false)notes.push('Dado de baja');
    if(m.incompletas)notes.push(`${m.incompletas} ${m.incompletas===1?'jornada incompleta':'jornadas incompletas'}`);
    if(m.pd)notes.push(`${m.pd} ${m.pd===1?'día pendiente':'días pendientes'}`);
    if(m.sd)notes.push(`${m.sd} ${m.sd===1?'día sin datos':'días sin datos'}`);
    return notes.join(' · ')||'—';
  }

  function summarySheet(reports,meta){
    const widths=[6,40,12,12,11,11,10,12,12,13,13,12,36],sheet=page(widths,meta.title),first=10,end=first+reports.length-1,total=end+1;
    heading(sheet,widths.length,meta.title,meta);
    const all=reports.map(r=>metrics(r)),sum=key=>all.reduce((n,m)=>n+m[key],0);
    const P=sum('p'),T=sum('t'),F=sum('f'),hours=sum('hours'),attendance=P+T+F?(P+T)/(P+T+F):'—',punctuality=P+T?P/(P+T):'—';
    // Indicadores en tarjetas: cada una ocupa una o dos columnas y toma su valor de la fila de total.
    const tiles=[[1,2,'Asistencia','kpi',attendance,'kpiPct',`J${total}`],[3,4,'Puntualidad','kpi',punctuality,'kpiPct',`K${total}`],[5,6,'Colaboradores','kpi',reports.length,'kpiNumber',`COUNTA(B${first}:B${end})`],[7,8,'Puntuales','kpiGreenLabel',P,'kpiGreen',`E${total}`],[9,10,'Tardanzas','kpiAmberLabel',T,'kpiAmber',`F${total}`],[11,12,'Faltas','kpiRedLabel',F,'kpiRed',`G${total}`],[13,13,'Horas válidas','kpi',hours,'kpiHours',`I${total}`]];
    const labels=[],values=[];
    for(const [start,end_,label,labelStyle,value,valueStyle,formula] of tiles){
      for(let c=start;c<=end_;c++){labels.push([c===start?label:'',labelStyle]);values.push(c===start?[value,valueStyle,formula]:['',valueStyle]);}
      if(end_>start){sheet.merge(`${col(start)}5:${col(end_)}5`);sheet.merge(`${col(start)}6:${col(end_)}6`);}
    }
    sheet.row(5,labels,22);sheet.row(6,values,32);
    sheet.band(8,1,widths.length,'Asistencia por colaborador','context',24);
    sheet.row(9,headers(['N.º','Colaborador / Área','DNI','Ingreso','Puntuales','Tardanzas','Faltas','Justificados','Horas válidas','Asistencia','Puntualidad','Nivel','Observaciones'],[1,12]),30);
    reports.forEach((r,i)=>{
      const n=first+i,m=all[i],s=zebra('number',i),notes=observations(r,m),days=m.p+m.t+m.f;
      const ingreso=validDate(r.person.contrato_inicio)?[serial(r.person.contrato_inicio),zebra('date',i)]:['Sin registrar',s];
      sheet.row(n,[[i+1,s],identity(r,i),[String(r.person.dni||'—'),s],ingreso,[m.p,s],[m.t,s],[m.f,s],[m.j,s],[m.hours,zebra('hours',i)],
        [days?(m.p+m.t)/days:'—',zebra('pct',i),`IF(E${n}+F${n}+G${n}=0,"—",(E${n}+F${n})/(E${n}+F${n}+G${n}))`],
        [m.p+m.t?m.p/(m.p+m.t):'—',zebra('pct',i),`IF(E${n}+F${n}=0,"—",E${n}/(E${n}+F${n}))`],
        [levelValue(days,days?(m.p+m.t)/days:0),s,levelFormula(`E${n}+F${n}+G${n}`,`J${n}`)],[notes,zebra('text',i)]],Math.max(identityHeight(r),12+13*Math.ceil(notes.length/34)));
    });
    sheet.row(total,[['','total'],[`Total · ${peopleLabel(reports.length)}`,'totalLeft'],['','total'],['','total'],[P,'total',`SUM(E${first}:E${end})`],[T,'total',`SUM(F${first}:F${end})`],[F,'total',`SUM(G${first}:G${end})`],[sum('j'),'total',`SUM(H${first}:H${end})`],[hours,'totalHours',`SUM(I${first}:I${end})`],
      [attendance,'totalPct',`IF(E${total}+F${total}+G${total}=0,"—",(E${total}+F${total})/(E${total}+F${total}+G${total}))`],[punctuality,'totalPct',`IF(E${total}+F${total}=0,"—",E${total}/(E${total}+F${total}))`],
      [levelValue(P+T+F,typeof attendance==='number'?attendance:0),'total',levelFormula(`E${total}+F${total}+G${total}`,`J${total}`)],['','total']],27);
    sheet.band(total+2,1,widths.length,'Asistencia = días con ingreso (puntual o tarde) ÷ días evaluados (puntual, tarde o falta). Justificados, días libres y no laborables no cuentan.','note',22);
    sheet.band(total+3,1,widths.length,'Puntualidad = ingresos puntuales ÷ días con ingreso. Horas válidas: jornadas cerradas con ingreso puntual, tarde o justificado.','note',22);
    sheet.band(total+4,1,widths.length,'Nivel según asistencia: Excelente desde 90 % · Regular desde 75 % y por debajo de 90 % · Bajo por debajo de 75 %.','note',22);
    statusRules(sheet,`L${first}:L${total}`);
    sheet.rules.push(`<conditionalFormatting sqref="J${first}:J${end}"><cfRule type="dataBar" priority="4"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FFD8B49E"/></dataBar></cfRule></conditionalFormatting>`);
    return sheet.output('Resumen',total+4,{freeze:9,freezeCol:2,filter:`A9:M${end}`});
  }

  // Un bloque por mes: días 1–31 con su inicial, códigos con color y totales de la persona.
  function monthlySheet(reports,meta){
    const widths=[40,...Array(31).fill(4.6),6,6,6,12],sheet=page(widths,meta.title),last=widths.length;
    heading(sheet,last,'Asistencia mensual',meta,'P puntual · T tarde · F falta · J justificado · DL día libre · PD pendiente · NG no gestiona · SD sin datos · — no laborable · Vacío: fuera del período o antes del ingreso.');
    const months=[];
    for(let d=new Date(meta.from.slice(0,7)+'-01T00:00:00Z');d.toISOString().slice(0,10)<=meta.to;d.setUTCMonth(d.getUTCMonth()+1))months.push(d.toISOString().slice(0,7));
    let n=6;
    for(const month of months){
      const [year,m]=month.split('-').map(Number),length=new Date(Date.UTC(year,m,0)).getUTCDate();
      const label=new Date(Date.UTC(year,m-1,1)).toLocaleDateString('es-PE',{month:'long',year:'numeric',timeZone:'UTC'});
      sheet.band(n,1,last,label.charAt(0).toUpperCase()+label.slice(1),'context',24);n++;
      sheet.row(n,[['Colaborador / Área','headLeft'],...Array.from({length:31},(_,i)=>[i<length?`${i+1}\n${WEEK[new Date(Date.UTC(year,m-1,i+1)).getUTCDay()]}`:'','head']),...headers(['P','T','F','Asist.'])],32);n++;
      reports.forEach((r,i)=>{
        const byDate=new Map(r.days.map(d=>[d.date,d])),start=validDate(r.person.contrato_inicio)?String(r.person.contrato_inicio).slice(0,10):'';
        const cells=Array.from({length:31},(_,k)=>{
          const iso=`${month}-${String(k+1).padStart(2,'0')}`;
          if(k>=length||iso<meta.from||iso>meta.to||start&&iso<start)return ['',zebra('number',i)];
          const d=byDate.get(iso),key=d?.key||'sin_datos';
          return [code(key)[0],codeStyle(key,i)];
        });
        const count=v=>cells.filter(c=>c[0]===v).length,range=`B${n}:AF${n}`,p=count('P'),t=count('T'),f=count('F');
        sheet.row(n,[identity(r,i),...cells,[p,zebra('number',i),`COUNTIF(${range},"P")`],[t,zebra('number',i),`COUNTIF(${range},"T")`],[f,zebra('number',i),`COUNTIF(${range},"F")`],[p+t+f?(p+t)/(p+t+f):'—',zebra('pct',i),`IF(AG${n}+AH${n}+AI${n}=0,"—",(AG${n}+AH${n})/(AG${n}+AH${n}+AI${n}))`]],identityHeight(r));
        n++;
      });
      n++;
    }
    return sheet.output('Asistencia mensual',n-2,{freeze:4,freezeCol:1,tab:'A25C42'});
  }

  // Cada día evaluable de cada persona, agrupado por colaborador (el color alterna por persona).
  // Archivos subidos ese día por tipo; subir un archivo no implica que esté aprobado.
  const EVIDENCE=[['entrada','Foto de entrada'],['rpe','RPE'],['comparticiones','Facebook'],['salida','Foto de salida'],['asignado','Asignación']];
  const evidenceText=d=>EVIDENCE.map(([key,label])=>{const n=d.groups?.[key]?.length||0;return n?label+(n>1?` (${n})`:''):'';}).filter(Boolean).join(' · ')||'—';
  // Colaborador y área en la misma casilla, como en las demás hojas; el alto de fila se ajusta al nombre.
  function detailSheet(reports,meta){
    const identityWidth=44,widths=[17,identityWidth,14,10,10,16,12,...(meta.evidence?[42]:[])],sheet=page(widths,meta.title),lastCol=col(widths.length);
    heading(sheet,widths.length,'Detalle diario',meta,'Entrada y salida en hora de Lima. No se listan los días no laborables ni los de no gestión.'+(meta.evidence?' Evidencias: archivos subidos ese día; no implica aprobación.':''));
    sheet.row(6,headers(['Fecha','Colaborador / Área','Estado','Entrada','Salida','Jornada','Horas válidas',...(meta.evidence?['Evidencias']:[])],[0,1,7]),30);
    let n=7;
    reports.forEach((r,i)=>{
      for(const d of [...r.days].filter(d=>!['no_laborables','no_gestiona'].includes(d.key)&&d.date>=meta.from&&d.date<=meta.to).sort((a,b)=>a.date.localeCompare(b.date))){
        const [,style,label]=code(d.key),s=zebra('number',i);
        const evidence=meta.evidence?evidenceText(d):'';
        sheet.row(n,[[serial(d.date),zebra('day',i)],identity(r,i),[label,style==='codeMuted'?zebra('codeMuted',i):style],[d.arrival||'—',s],[d.exit||'—',s],[d.jornada||'—',s],counted(d)?[Number(d.sourceDay.horas),zebra('hours',i)]:['—',s],...(meta.evidence?[[evidence,zebra('text',i)]]:[])],Math.max(identityHeight(r,identityWidth),12+14*wrapLines(evidence,38)));
        n++;
      }
    });
    if(n===7){sheet.band(7,1,widths.length,'Sin días evaluables en el período.','note',24);n++;}
    return sheet.output('Detalle diario',n-1,{freeze:6,filter:n>8?`A6:${lastCol}${n-1}`:'',tab:'956C54'});
  }

  const MODES={presencial:['Presencial','modePresencial'],virtual:['Virtual','modeVirtual'],opcional:['Opcional','modeOpcional'],no_gestiona:['No gestiona','modeOff']};
  function scheduleCell(p,dow){
    const day=(p.horario_vigente||p.horario_semanal)?.[String(dow)]||{},mode=day.mod||((p.dias_laborables||[]).map(Number).includes(dow)?'virtual':'no_gestiona');
    const [label,style]=MODES[mode]||['Sin configurar','modeOff'];
    if(mode==='no_gestiona')return [label,style];
    const start=day.ini||p.hora_inicio,end=day.fin||p.hora_fin;
    const hours=start&&end?`${String(start).slice(0,5)} – ${String(end).slice(0,5)}${end<=start?' (+1 día)':''}`:'Horario sin completar';
    return [`${label}\n${hours}`,style];
  }
  function scheduleSheet(reports,meta){
    const widths=[40,...Array(7).fill(19),13],sheet=page(widths,meta.title);
    heading(sheet,widths.length,'Horario semanal vigente',meta,'Verde: presencial · Crema: virtual · Ámbar: opcional · Gris: no gestiona. (+1 día): salida al día siguiente.',{context:`Vigente al ${plainDate(meta.today)}`,status:'HORARIO ACTUAL · No muestra cambios anteriores del período.'});
    sheet.row(6,headers(['Colaborador / Área',...DAYS,'Días presenciales'],[0]),30);
    reports.forEach((r,i)=>{
      const week=Array.from({length:7},(_,k)=>scheduleCell(r.person,k+1)),presencial=week.filter(c=>c[1]==='modePresencial').length;
      sheet.row(7+i,[identity(r,i),...week,[presencial,zebra('number',i)]],Math.max(identityHeight(r),40));
    });
    const end=6+reports.length;
    return sheet.output('Horarios',end,{freeze:6,freezeCol:1,filter:`A6:I${end}`,tab:'B07C5E'});
  }

  /* options: {title, scope, today, generatedAt, evidence}. evidence agrega la columna Evidencias al Detalle diario.
     Devuelve {styles, sheets} para KJAFacebookExcel.buildWorkbook. */
  function create(bundle,options={}){
    if(!bundle?.reports?.length)throw Error('Selecciona al menos un colaborador.');
    const reports=[...bundle.reports].sort((a,b)=>String(a.person.area||'Sin área').localeCompare(String(b.person.area||'Sin área'),'es')||String(a.person.nombre).localeCompare(String(b.person.nombre),'es'));
    const today=options.today||new Date().toLocaleDateString('en-CA',{timeZone:'America/Lima'});
    const meta={title:options.title||'Asistencia de colaboradores',scope:options.scope||peopleLabel(reports.length),from:bundle.range.from,to:bundle.range.to,today,provisional:bundle.range.to>=today,evidence:!!options.evidence,updated:updatedFormat.format(options.generatedAt?new Date(options.generatedAt):new Date())};
    return {styles,sheets:[summarySheet(reports,meta),monthlySheet(reports,meta),detailSheet(reports,meta),scheduleSheet(reports,meta)]};
  }
  root.KJAAttendanceBrandExcel={create,build:(bundle,options)=>{const book=create(bundle,options);return root.KJAFacebookExcel.buildWorkbook(book.sheets,book.styles);}};
})(globalThis);

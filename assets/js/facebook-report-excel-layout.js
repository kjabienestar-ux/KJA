/* Presentación de los reportes Facebook en el generador OOXML del portal. */
(function(root){
  'use strict';
  const x=v=>String(v??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  const col=n=>{let s='';for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
  const serial=date=>Date.parse(date+'T00:00:00Z')/86400000+25569;
  const plainDate=date=>date.split('-').reverse().join('/');
  const updatedFormat=new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
  const rate=(yes,no)=>yes+no?yes/(yes+no):'—';
  const rateFormula=(yes,no)=>`IF(${yes}+${no}=0,"—",${yes}/(${yes}+${no}))`;
  const countFormula=(range,value)=>`COUNTIF(${range},"${value}")`;
  const peopleLabel=n=>`${n} ${n===1?'colaborador':'colaboradores'}`;
  const count=(cells,value)=>cells.filter(c=>c.value===value).length;
  const status=(yes,no)=>{
    const pct=rate(yes,no);
    return pct==='—'?'Sin evaluar':pct>=.8?'Excelente':pct>=.5?'Regular':'Bajo';
  };
  const statusFormula=(values,pct)=>`IF(${values}=0,"Sin evaluar",IF(${pct}>=0.8,"Excelente",IF(${pct}>=0.5,"Regular","Bajo")))`;

  const ink='36241E',muted='654E43',accent='803828',cream='F8F1E9',line='E4D7CD';
  const green='1D6042',greenBg='E8F3EB',red='902D32',redBg='FAEBE8',amber='754A22',amberBg='FDEDD0';
  const font=(size,color,bold=false)=>`<font>${bold?'<b/>':''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Calibri"/></font>`;
  const fill=color=>`<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`;
  const fonts=[font(11,ink),font(21,'FFFFFF',true),font(10,muted),font(10,'FFFFFF',true),font(11,ink,true),font(10,green,true),font(10,red,true),font(18,ink,true),font(18,green,true),font(18,red,true),font(10,amber,true)];
  const fills=['<fill><patternFill patternType="none"/></fill>','<fill><patternFill patternType="gray125"/></fill>',...['FFFFFF','FCF9F5',accent,cream,greenBg,redBg,amberBg,'543329'].map(fill)];
  const borders=['<border><left/><right/><top/><bottom/><diagonal/></border>',`<border><left/><right/><top/><bottom style="thin"><color rgb="FF${line}"/></bottom><diagonal/></border>`];
  const formats=[[164,'0.0%'],[165,'[$-es-PE]ddd dd mmm']];
  // font, fill, border, number format, alignment, indent
  const specs={
    plain:[0,0,0], identity:[0,2,1,0,'left',1], identityAlt:[0,3,1,0,'left',1], name:[4,2,1], nameAlt:[4,3,1],
    number:[0,2,1,0,'center'], numberAlt:[0,3,1,0,'center'], pct:[4,2,1,164,'center'], pctAlt:[4,3,1,164,'center'],
    excluded:[2,2,1,0,'center'], excludedAlt:[2,3,1,0,'center'], yes:[5,6,1,0,'center'], no:[6,7,1,0,'center'],
    banner:[1,9,0,0,'left',1], context:[4,5,0,0,'left',1], note:[2,0,0,0,'left',1], warning:[10,8,0,0,'left',1],
    head:[3,4,0,0,'center'], headLeft:[3,4,0,0,'left',1], dateHead:[3,4,0,165,'center'],
    kpi:[2,5,0,0,'center'], kpiNumber:[7,5,0,0,'center'], kpiPct:[7,5,0,164,'center'],
    kpiYes:[8,6,0,0,'center'], kpiNo:[9,7,0,0,'center'], kpiYesLabel:[5,6,0,0,'center'], kpiNoLabel:[6,7,0,0,'center'],
    total:[4,5,1,0,'center'], totalLeft:[4,5,1,0,'left',1], totalPct:[4,5,1,164,'center']
  };
  const styleIds=Object.fromEntries(Object.keys(specs).map((name,i)=>[name,i]));
  const signals=[[green,greenBg],[red,redBg],[amber,amberBg]];
  const styles=`<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formats.length}">${formats.map(([id,code])=>`<numFmt numFmtId="${id}" formatCode="${code}"/>`).join('')}</numFmts><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${styleIds.totalPct+1}">${Object.values(specs).map(([f,b,br,n=0,align='left',indent=0])=>`<xf numFmtId="${n}" fontId="${f}" fillId="${b}" borderId="${br}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"${indent?` indent="${indent}"`:''}/></xf>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="${signals.length}">${signals.map(([color,bg])=>`<dxf><font><b/><color rgb="FF${color}"/></font><fill><patternFill patternType="solid"><fgColor rgb="FF${bg}"/><bgColor rgb="FF${bg}"/></patternFill></fill></dxf>`).join('')}</dxfs></styleSheet>`;

  function cell(ref,value,style,formula){
    const richText=value&&typeof value==='object';
    const numeric=typeof value==='number'&&Number.isFinite(value);
    const type=numeric?'':formula?' t="str"':' t="inlineStr"';
    const content=numeric||formula?`<v>${x(value)}</v>`:richText?stackedText(value):`<is><t xml:space="preserve">${x(value)}</t></is>`;
    return `<c r="${ref}" s="${styleIds[style]}"${type}>${formula?`<f>${x(formula)}</f>`:''}${content}</c>`;
  }
  function stackedText({primary,secondary}){
    return `<is><r><rPr><b/><sz val="11"/><color rgb="FF${ink}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${x(primary)}\n</t></r><r><rPr><sz val="10"/><color rgb="FF${muted}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${x(secondary)}</t></r></is>`;
  }
  function page(widths){
    const rows=[],merges=[],rules=[],last=col(widths.length);
    function row(n,cells,height=23){
      rows.push(`<row r="${n}" ht="${height}" customHeight="1">${cells.map((c,i)=>cell(col(i+1)+n,...c)).join('')}</row>`);
    }
    function band(n,start,end,value,style,height){
      if(end>start)merges.push(`${col(start)}${n}:${col(end)}${n}`);
      const cells=Array.from({length:end-start+1},(_,i)=>cell(col(start+i)+n,i?'':value,style)).join('');
      rows.push(`<row r="${n}" ht="${height}" customHeight="1">${cells}</row>`);
    }
    function output(name,lastRow,{freeze,freezeCol=0,filter='',tab=accent,wide=false}={}){
      const pane=freezeCol?'bottomRight':'bottomLeft',first=`${col(freezeCol+1)}${freeze+1}`;
      const freezeXml=`<pane ${freezeCol?`xSplit="${freezeCol}" `:''}ySplit="${freeze}" topLeftCell="${first}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${first}" sqref="${first}"/>`;
      const xml=`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><tabColor rgb="FF${tab}"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${lastRow}"/><sheetViews><sheetView showGridLines="0" showRowColHeaders="1" zoomScale="100" workbookViewId="0">${freezeXml}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="23"/><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${filter?`<autoFilter ref="${filter}"/>`:''}${merges.length?`<mergeCells count="${merges.length}">${merges.map(ref=>`<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`:''}${rules.join('')}<printOptions horizontalCentered="1"/><pageMargins left="0.32" right="0.32" top="0.4" bottom="0.4" header="0.15" footer="0.15"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="${wide?0:1}" fitToHeight="0"/><headerFooter><oddFooter>&amp;LKJA · Comparticiones de Facebook&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>`;
      return {name,xml,last:`${last}${lastRow}`,repeat:freeze,repeatThroughColumn:wide&&freezeCol?col(freezeCol):''};
    }
    return {row,band,output,rules};
  }
  function heading(sheet,width,title,meta,extra=''){
    const context=`${plainDate(meta.desde)} al ${plainDate(meta.hasta)}  ·  ${meta.area||'Todas las áreas'}`;
    const updated=meta.generado_at?`  ·  Actualizado ${updatedFormat.format(new Date(meta.generado_at))} (Lima)`:'';
    sheet.band(1,1,width,title,'banner',37);
    sheet.band(2,1,width,context+updated,'context',25);
    sheet.band(3,1,width,meta.provisional?'PROVISIONAL · Los «No» de franjas abiertas pueden cambiar.':'PERÍODO CERRADO',meta.provisional?'warning':'note',22);
    if(extra)sheet.band(4,1,width,extra,'note',24);
  }
  function names(g){
    return g.persons.map(p=>({...p,area:g.area,yes:count(p.cells,'Sí'),no:count(p.cells,'No')}));
  }
  function totals(people){
    return people.reduce((sum,p)=>({yes:sum.yes+p.yes,no:sum.no+p.no,excluded:sum.excluded+p.cells.length-p.yes-p.no}),{yes:0,no:0,excluded:0});
  }
  function statusRules(sheet,range,values,priority=1){
    sheet.rules.push(`<conditionalFormatting sqref="${range}">${values.map(([value,id],i)=>`<cfRule type="cellIs" dxfId="${id}" priority="${i+priority}" operator="equal"><formula>"${value}"</formula></cfRule>`).join('')}</conditionalFormatting>`);
  }
  const statusColors=[['Excelente',0],['Regular',2],['Bajo',1]];
  const evidenceColors=[['Sí',0],['No',1]];
  const style=(name,i)=>i%2?`${name}Alt`:name;
  const headers=(labels,left=[])=>labels.map((v,i)=>[v,left.includes(i)?'headLeft':'head']);
  const dateHeaders=dates=>dates.map(date=>[serial(date),'dateHead']);
  const evidence=(cells,i)=>cells.map(({value})=>[value,value==='Sí'?'yes':value==='No'?'no':style('excluded',i)]);
  const identity=(p,i)=>[{primary:p.nombre,secondary:p.area},style('identity',i)];
  const identityHeader='Colaborador / Área';
  const identityWidth=43;
  const rowHeight=p=>12+13*(Math.ceil(p.nombre.length/36)+Math.ceil(p.area.length/39));
  const dailyCounts=(people,i,value)=>people.filter(p=>p.cells[i]?.value===value).length;

  function areaSheet(groups,meta,summary){
    const sheet=page([40,15,15,15,15,17,17]),first=10,end=first+groups.length-1,total=end+1;
    const {yes,no,excluded,people}=summary,pct=rate(yes,no);
    heading(sheet,7,'Comparticiones de Facebook',meta);
    sheet.row(5,[['Cumplimiento','kpi'],['Personas','kpi'],['Con evidencia','kpiYesLabel'],['Sin evidencia','kpiNoLabel'],['Evaluados','kpi'],['Fuera de evaluación','kpi'],['Áreas','kpi']],22);
    sheet.row(6,[[pct,'kpiPct',`F${total}`],[people,'kpiNumber',`B${total}`],[yes,'kpiYes',`C${total}`],[no,'kpiNo',`D${total}`],[yes+no,'kpiNumber',`E${total}`],[excluded,'kpiNumber',`B${total}*${groups[0].dates.length}-E${total}`],[groups.length,'kpiNumber',`COUNTA(A${first}:A${end})`]],30);
    sheet.band(8,1,7,'Cumplimiento por área', 'context',24);
    sheet.row(9,headers(['Área','Personas','Con evidencia','Sin evidencia','Evaluados','Cumplimiento','Nivel'],[0]),29);
    groups.forEach((g,i)=>{
      const r=first+i,s=style('number',i);
      const y=g.totals.reduce((sum,t)=>sum+t.yes,0),n=g.totals.reduce((sum,t)=>sum+t.no,0);
      sheet.row(r,[[g.area,style('name',i)],[g.persons.length,s],[y,s],[n,s],[y+n,s,`C${r}+D${r}`],[rate(y,n),style('pct',i),rateFormula(`C${r}`,`D${r}`)],[status(y,n),s,statusFormula(`E${r}`,`F${r}`)]],Math.max(26,13+13*Math.ceil(g.area.length/34)));
    });
    sheet.row(total,[['Total del período','totalLeft'],[people,'total',`SUM(B${first}:B${end})`],[yes,'total',`SUM(C${first}:C${end})`],[no,'total',`SUM(D${first}:D${end})`],[yes+no,'total',`C${total}+D${total}`],[pct,'totalPct',rateFormula(`C${total}`,`D${total}`)],[status(yes,no),'total',statusFormula(`E${total}`,`F${total}`)]],27);
    sheet.band(total+2,1,7,'Cumplimiento = Sí / (Sí + No). Fuera de evaluación reúne las causas que figuran en Revisión diaria.','note',22);
    sheet.band(total+3,1,7,'Excelente desde 80% · Regular desde 50% y por debajo de 80% · Bajo por debajo de 50%.','note',22);
    statusRules(sheet,`G${first}:G${total}`,statusColors);
    sheet.rules.push(`<conditionalFormatting sqref="F${first}:F${end}"><cfRule type="dataBar" priority="4"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FFD8B49E"/></dataBar></cfRule></conditionalFormatting>`);
    return sheet.output('Por Área',total+3,{freeze:9,filter:`A9:G${end}`});
  }

  function personSheet(people,meta,summary){
    const sheet=page([7,identityWidth,15,15,17,15,17,16]),first=7,end=first+people.length-1,total=end+1;
    const {yes,no,excluded}=summary;
    heading(sheet,8,'Cumplimiento por persona',meta,'Cada evaluación corresponde a una persona en una fecha. Los días fuera de evaluación no afectan el porcentaje.');
    sheet.row(6,headers(['N.º',identityHeader,'Con evidencia','Sin evidencia','Fuera de evaluación','Evaluados','Cumplimiento','Nivel']),30);
    people.forEach((p,i)=>{
      const r=first+i,s=style('number',i),y=p.yes,n=p.no;
      sheet.row(r,[[i+1,s],identity(p,i),[y,s],[n,s],[p.cells.length-y-n,s],[y+n,s,`C${r}+D${r}`],[rate(y,n),style('pct',i),rateFormula(`C${r}`,`D${r}`)],[status(y,n),s,statusFormula(`F${r}`,`G${r}`)]],rowHeight(p));
    });
    sheet.row(total,[['','total'],[`Total · ${peopleLabel(people.length)}`,'totalLeft'],[yes,'total',`SUM(C${first}:C${end})`],[no,'total',`SUM(D${first}:D${end})`],[excluded,'total',`SUM(E${first}:E${end})`],[yes+no,'total',`C${total}+D${total}`],[rate(yes,no),'totalPct',rateFormula(`C${total}`,`D${total}`)],[status(yes,no),'total',statusFormula(`F${total}`,`G${total}`)]],27);
    statusRules(sheet,`H${first}:H${total}`,statusColors);
    return sheet.output('Por Persona',total,{freeze:6,freezeCol:2,filter:`A6:H${end}`,tab:'A25C42'});
  }

  function matrixSheet(people,dates,meta,summary){
    const widths=[identityWidth,...dates.map(()=>17),12,12,16],sheet=page(widths),last=col(widths.length);
    const wide=dates.length>7;
    const first=7,end=first+people.length-1,endDate=col(dates.length+1),yesCol=col(dates.length+2),noCol=col(dates.length+3);
    heading(sheet,wide?7:widths.length,'Revisión diaria',meta,'Sí = con evidencia · No = sin evidencia al consultar · Los demás estados quedan fuera de la evaluación.');
    sheet.row(6,[...headers([identityHeader]),...dateHeaders(dates),...headers(['Total Sí','Total No','Cumplimiento'])],29);
    people.forEach((p,i)=>{
      const r=first+i,range=`B${r}:${endDate}${r}`,s=style('number',i);
      sheet.row(r,[identity(p,i),...evidence(p.cells,i),[p.yes,s,countFormula(range,'Sí')],[p.no,s,countFormula(range,'No')],[rate(p.yes,p.no),style('pct',i),rateFormula(`${yesCol}${r}`,`${noCol}${r}`)]],rowHeight(p));
    });
    const yesRow=end+1,noRow=end+2,pctRow=end+3;
    const bucket=(label,value,sum,target)=>[[label,'totalLeft'],...dates.map((_,i)=>{
      const c=col(i+2);
      return [dailyCounts(people,i,value),'total',countFormula(`${c}${first}:${c}${end}`,value)];
    }),...['Sí','No'].map(v=>v===value?[sum,'total',`SUM(${target}${first}:${target}${end})`]:['','total']),['','total']];
    sheet.row(yesRow,bucket('Con evidencia','Sí',summary.yes,yesCol));
    sheet.row(noRow,bucket('Sin evidencia','No',summary.no,noCol));
    sheet.row(pctRow,[['Cumplimiento','totalLeft'],...dates.map((_,i)=>{
      const c=col(i+2);
      return [rate(dailyCounts(people,i,'Sí'),dailyCounts(people,i,'No')),'totalPct',rateFormula(`${c}${yesRow}`,`${c}${noRow}`)];
    }),['','total'],['','total'],[rate(summary.yes,summary.no),'totalPct',rateFormula(`${yesCol}${yesRow}`,`${noCol}${noRow}`)]]);
    statusRules(sheet,`B${first}:${endDate}${end}`,evidenceColors);
    return sheet.output('REVISION DIARIA',pctRow,{freeze:6,freezeCol:1,filter:`A6:${last}${end}`,tab:'956C54',wide});
  }

  function createPreview(people,dates,meta){
    const query=(meta.search||'').trim(),search=query.toLowerCase();
    people=people.filter(p=>!search||p.nombre.toLowerCase().includes(search)||p.area.toLowerCase().includes(search));
    if(!people.length){const error=new Error('No hay colaboradores que coincidan con la búsqueda.');error.code='EMPTY_PREVIEW';throw error;}
    const widths=[7,identityWidth,...dates.map(()=>17),12,12,16,16],sheet=page(widths),last=col(widths.length);
    const wide=dates.length>7;
    const first=7,end=first+people.length-1,total=end+1,lastDate=col(dates.length+2),yesCol=col(dates.length+3),noCol=col(dates.length+4),pctCol=col(dates.length+5);
    const filters=[query?`Búsqueda «${query}»`:'',meta.personFilter].filter(Boolean);
    heading(sheet,wide?8:widths.length,'Comparticiones por persona',meta,filters.join(' · ')||'Sí = con evidencia · No = sin evidencia al consultar');
    sheet.row(6,[...headers(['N.º',identityHeader]),...dateHeaders(dates),...headers(['Total Sí','Total No','Cumplimiento','Nivel'])],31);
    people.forEach((p,i)=>{
      const r=first+i,range=`C${r}:${lastDate}${r}`,s=style('number',i),y=p.yes,n=p.no;
      sheet.row(r,[[i+1,s],identity(p,i),...evidence(p.cells,i),[y,s,countFormula(range,'Sí')],[n,s,countFormula(range,'No')],[rate(y,n),style('pct',i),rateFormula(`${yesCol}${r}`,`${noCol}${r}`)],[status(y,n),s,statusFormula(`${yesCol}${r}+${noCol}${r}`,`${pctCol}${r}`)]],rowHeight(p));
    });
    const {yes,no}=totals(people);
    sheet.row(total,[['','total'],[{primary:'Total por fecha (Sí / No)',secondary:peopleLabel(people.length)},'totalLeft'],...dates.map((_,i)=>{
      const c=col(i+3),range=`${c}${first}:${c}${end}`;
      return [`${dailyCounts(people,i,'Sí')} / ${dailyCounts(people,i,'No')}`,'total',`${countFormula(range,'Sí')}&" / "&${countFormula(range,'No')}`];
    }),[yes,'total',`SUM(${yesCol}${first}:${yesCol}${end})`],[no,'total',`SUM(${noCol}${first}:${noCol}${end})`],[rate(yes,no),'totalPct',rateFormula(`${yesCol}${total}`,`${noCol}${total}`)],['','total']],38);
    statusRules(sheet,`C${first}:${lastDate}${end}`,evidenceColors);
    statusRules(sheet,`${last}${first}:${last}${end}`,statusColors,3);
    return {styles,sheets:[sheet.output('Vista por persona',total,{freeze:6,freezeCol:2,filter:`A6:${last}${end}`,wide})]};
  }

  function create(groups,meta){
    const people=groups.flatMap(names).sort((a,b)=>a.area.localeCompare(b.area,'es')||a.nombre.localeCompare(b.nombre,'es'));
    const dates=groups[0].dates;
    if(meta.view==='person')return createPreview(people,dates,meta);
    const summary={...totals(people),people:people.length};
    return {styles,sheets:[areaSheet(groups,meta,summary),personSheet(people,meta,summary),matrixSheet(people,dates,meta,summary)]};
  }
  root.KJAFacebookExcelLayout={create};
})(globalThis);

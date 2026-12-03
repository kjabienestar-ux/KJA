/* PDF de todo el período: resumen por área y matrices por persona y fecha. */
(function(root){
  'use strict';
  let loading;
  function script(src){return new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=src;el.onload=resolve;el.onerror=()=>{el.remove();reject(new Error('No se pudo cargar el generador PDF. Inténtalo nuevamente.'));};document.head.append(el);});}
  async function load(){
    if(root.jspdf?.jsPDF&&root.jspdf.jsPDF.API.autoTable)return;
    if(!loading)loading=(async()=>{
      if(!root.jspdf?.jsPDF)await script('assets/js/vendor/jspdf-4.2.1.umd.min.js');
      if(!root.jspdf.jsPDF.API.autoTable)await script('assets/js/vendor/jspdf-autotable-5.0.7.min.js');
    })().catch(error=>{loading=null;throw error;});
    await loading;
  }
  const ink=[54,36,30],muted=[101,78,67],accent=[128,56,40],line=[228,215,205];
  const cream=[248,241,233],stripe=[252,249,245],green=[29,96,66],greenBg=[232,243,235],red=[144,45,50],redBg=[250,235,232];
  const dateFormat=new Intl.DateTimeFormat('es-PE',{timeZone:'UTC',weekday:'short',day:'2-digit',month:'short'});
  const updatedFormat=new Intl.DateTimeFormat('es-PE',{timeZone:'America/Lima',dateStyle:'short',timeStyle:'short'});
  const percentFormat=new Intl.NumberFormat('es-PE',{style:'percent',maximumFractionDigits:1});
  const displayDate=value=>dateFormat.format(new Date(value+'T12:00:00Z'));
  const fullDate=value=>value.split('-').reverse().join('/');
  const percent=(yes,no)=>yes+no?percentFormat.format(yes/(yes+no)):'-';
  function text(doc,value,x,y,{size=9,color=ink,bold=false,align='left'}={}){
    doc.setTextColor(...color);doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);
    doc.text(String(value),x,y,{align});
  }
  function showStatus({section,column,cell}){
    if(section!=='body'||column.index===0)return;
    if(cell.raw==='Sí'||cell.raw==='No'){
      const yes=cell.raw==='Sí';
      cell.styles.fillColor=yes?greenBg:redBg;
      cell.styles.textColor=yes?green:red;
      cell.styles.fontStyle='bold';
    }else if(typeof cell.raw==='string'&&!cell.raw.includes('%')){
      cell.styles.textColor=muted;
      cell.styles.fontSize=8;
    }
  }
  function build(groups,meta){
    if(!groups.length)throw new Error('No hay áreas para exportar.');
    const doc=new root.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
    doc.setProperties({title:`Comparticiones de Facebook | ${meta.desde} al ${meta.hasta}`,author:'KJA',subject:'Cumplimiento por área, persona y fecha'});
    const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight(),left=14,right=width-left,usable=right-left,bodyTop=48;
    const base={theme:'plain',margin:{top:bodyTop,left,right:left,bottom:20},rowPageBreak:'avoid',showHead:'everyPage',showFoot:'lastPage',
      styles:{font:'helvetica',fontSize:9,cellPadding:{top:1.7,right:2,bottom:1.7,left:2},valign:'middle',halign:'center',textColor:ink,overflow:'linebreak',lineColor:line,lineWidth:{bottom:0.15}},
      headStyles:{fillColor:accent,textColor:255,fontStyle:'bold'},
      footStyles:{fillColor:cream,textColor:ink,fontStyle:'bold'},
      alternateRowStyles:{fillColor:stripe}};
    const ranking=root.KJAFacebookReport.ranking(groups);
    const totals=ranking.reduce((sum,row)=>({people:sum.people+row.people,yes:sum.yes+row.yes,no:sum.no+row.no}),{people:0,yes:0,no:0});
    const evaluated=totals.yes+totals.no;
    const cards=[['Cumplimiento',percent(totals.yes,totals.no),ink,cream],['Con evidencia',totals.yes,green,greenBg],['Sin evidencia',totals.no,red,redBg],['Evaluaciones',evaluated,ink,cream]];
    const gap=3,cardWidth=(usable-gap*3)/4;
    cards.forEach(([label,value,color,fill],i)=>{
      const x=left+i*(cardWidth+gap);
      doc.setFillColor(...fill);doc.roundedRect(x,bodyTop,cardWidth,25,2,2,'F');
      text(doc,label,x+5,bodyTop+8,{size:9,bold:true,color});
      text(doc,value,x+5,bodyTop+20,{size:23,bold:true,color});
    });
    const noEvaluation=totals.people*groups[0].dates.length-evaluated;
    text(doc,`${totals.people} colaboradores · ${groups.length} áreas · ${noEvaluation} registros fuera de evaluación`,left,80,{color:muted});
    text(doc,'Comparación por área',left,91,{size:14,bold:true});
    text(doc,'Puestos por total de Sí. Los empates comparten puesto.',right,91,{color:muted,align:'right'});
    doc.autoTable({...base,startY:96,
      columnStyles:{0:{cellWidth:18},1:{cellWidth:usable-170,halign:'left'},2:{cellWidth:27},3:{cellWidth:24},4:{cellWidth:24},5:{cellWidth:31},6:{cellWidth:46}},
      head:[['Puesto','Área','Personas','Sí','No','Evaluados','Cumplimiento']],
      body:ranking.map(r=>[r.rank??'-',r.area,r.people,r.yes,r.no,r.evaluated,percent(r.yes,r.no)]),
      foot:[['','Total',totals.people,totals.yes,totals.no,evaluated,percent(totals.yes,totals.no)]],
      didParseCell({section,column,cell}){
        if(column.index===1)cell.styles.halign='left';
        if(section!=='body')return;
        if(column.index===3)cell.styles.textColor=green;
        if(column.index===4)cell.styles.textColor=red;
        if(column.index===6)cell.styles.fontStyle='bold';
      }
    });

    doc.addPage();
    const detailStart=doc.getNumberOfPages();
    let y=bodyTop;
    for(const group of groups){
      for(let start=0;start<group.dates.length;start+=7){
        const dates=group.dates.slice(start,start+7),count=dates.length,end=start+count;
        if(y>height-60){doc.addPage();y=bodyTop;}
        const columns={0:{cellWidth:64},[count+1]:{cellWidth:13},[count+2]:{cellWidth:13},[count+3]:{cellWidth:18}};
        dates.forEach((_,i)=>columns[i+1]={cellWidth:(usable-108)/count});
        const title=`${group.area}  ·  ${group.persons.length} ${group.persons.length===1?'persona':'personas'}${group.dates.length>7?`  ·  ${fullDate(dates[0])} al ${fullDate(dates.at(-1))}`:''}`;
        const daily=group.totals.slice(start,end),yes=daily.reduce((sum,t)=>sum+t.yes,0),no=daily.reduce((sum,t)=>sum+t.no,0);
        doc.autoTable({...base,startY:y,columnStyles:columns,pageBreak:group.persons.length<=5&&y>bodyTop?'avoid':'auto',
          styles:{...base.styles,cellPadding:{top:1.25,right:2,bottom:1.25,left:2}},
          head:[[{content:title,colSpan:count+4,styles:{halign:'left',fillColor:cream,textColor:ink,fontSize:11,cellPadding:2.2}}],['Colaborador',...dates.map(displayDate),'Sí','No','%']],
          body:group.persons.map(p=>{
            const cells=p.cells.slice(start,end),yes=cells.filter(c=>c.value==='Sí').length,no=cells.filter(c=>c.value==='No').length;
            return [p.nombre,...cells.map(c=>c.value),yes,no,percent(yes,no)];
          }),
          foot:[['Con evidencia',...daily.map(t=>t.yes),yes,'',''],['Sin evidencia',...daily.map(t=>t.no),'',no,''],['Evaluados',...daily.map(t=>t.yes+t.no),'','',percent(yes,no)]],
          didParseCell(data){
            if(data.column.index===0)data.cell.styles.halign='left';
            if(data.column.index<=count)showStatus(data);
          }
        });
        y=doc.lastAutoTable.finalY+7;
      }
    }
    const pages=doc.getNumberOfPages(),updated=updatedFormat.format(new Date(meta.generado_at));
    for(let page=1;page<=pages;page++){
      doc.setPage(page);
      text(doc,'KJA  /  GESTIÓN DE ASISTENCIA',left,14,{color:accent,size:8,bold:true});
      text(doc,page<detailStart?'Comparticiones de Facebook':'Comparticiones por persona y fecha',left,25,{size:23,bold:true});
      text(doc,`${fullDate(meta.desde)} al ${fullDate(meta.hasta)}  ·  Todas las áreas`,left,34,{color:muted});
      const state=meta.provisional?'PROVISIONAL':'PERÍODO CERRADO';
      doc.setFillColor(...(meta.provisional?[253,237,208]:greenBg));doc.roundedRect(right-37,10,37,8,2,2,'F');
      text(doc,state,right-18.5,15.2,{size:7.5,color:meta.provisional?muted:green,bold:true,align:'center'});
      text(doc,`Actualizado ${updated} (Lima)`,right,34,{color:muted,align:'right'});
      doc.setDrawColor(...line);doc.line(left,38,right,38);
      const hint=page<detailStart?'Cumplimiento = Sí / (Sí + No). El guion indica que no hubo evaluaciones.':'Sí = con evidencia. No = sin evidencia al consultar. Los totales y el % corresponden a las fechas del bloque.';
      text(doc,hint,left,43,{size:8,color:muted});
      if(meta.provisional)text(doc,'Los «No» de franjas abiertas pueden cambiar.',right,43,{size:8,color:muted,align:'right'});
      doc.line(left,height-14,right,height-14);
      text(doc,'Equipo activo y horarios actuales. Cada evaluación corresponde a una persona y una fecha.',left,height-9,{size:7.5,color:muted});
      text(doc,`${page} / ${pages}`,right,height-9,{size:7.5,color:muted,align:'right'});
    }
    return new Uint8Array(doc.output('arraybuffer'));
  }
  root.KJAFacebookPDF={load,build};
})(globalThis);

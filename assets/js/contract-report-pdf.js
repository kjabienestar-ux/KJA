/* PDF vectorial y paginado: mantiene juntas las dos barras y los datos de cada persona. */
(function(root){
  'use strict';
  let loading;
  const script=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('No se pudo cargar el generador PDF.'));};document.head.append(s);});
  async function load(){
    if(root.jspdf?.jsPDF?.API.autoTable)return;
    if(!loading)loading=(async()=>{if(!root.jspdf?.jsPDF)await script('assets/js/vendor/jspdf-4.2.1.umd.min.js');if(!root.jspdf.jsPDF.API.autoTable)await script('assets/js/vendor/jspdf-autotable-5.0.7.min.js');})().catch(e=>{loading=null;throw e;});
    await loading;
  }
  const ink=[54,36,30],muted=[101,78,67],accent=[128,56,40],green=[53,105,80],line=[228,215,205],cream=[248,241,233];
  function text(doc,s,x,y,size=9,color=ink,bold=false){doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(String(s),x,y);}
  function build(report){
    if(!report.rows.length)throw Error('No hay colaboradores activos para exportar.');
    const m=root.KJAContractReport,doc=new root.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
    const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight(),margin=14,usable=width-margin*2;
    doc.setProperties({title:`KJA | Contratos activos al ${report.today}`,author:'KJA',subject:`Finalización contractual y avance de horas · ${report.scopeLabel||'Todas las áreas'}`});
    const lines=(s,w,size=8)=>{doc.setFont('helvetica','normal');doc.setFontSize(size);return doc.splitTextToSize(s,w);};
    const body=report.rows.map((r,i)=>{
      const time=r.contractProgress===null?'Sin datos':m.percent(r.contractProgress);
      const hour=r.hoursProgress===null?'Sin datos':m.percent(r.hoursProgress);
      const hourDetail=r.tracks.length>1?r.tracks.map(t=>m.detail(t)).join('\n'):`${m.hours(r.done)}${r.meta!==null?' de '+m.hours(r.meta):' registradas'}\n${r.remaining!==null?m.hours(r.remaining)+' por completar':'Meta pendiente de confirmar'}`;
      return [`${String(i+1).padStart(2,'0')}  ${r.name}\n${r.area}\n${r.link}`,`${m.date(r.end)}\n${m.timing(r)}`,
        `${time}\n\n\n${m.date(r.start)}\nal ${m.date(r.end)}`,`${hour}\n\n\n${hourDetail}`,
        [m.projection(r),...r.issues.filter(issue=>issue!==m.projection(r))].join('\n')];
    });
    doc.autoTable({theme:'plain',startY:56,margin:{top:56,left:margin,right:margin,bottom:30},rowPageBreak:'avoid',showHead:'everyPage',
      styles:{font:'helvetica',fontSize:8.5,cellPadding:{top:3,right:3,bottom:3,left:3},textColor:ink,overflow:'linebreak',valign:'top',lineColor:line,lineWidth:{bottom:.15},minCellHeight:28},
      headStyles:{fillColor:accent,textColor:255,fontSize:8.5,fontStyle:'bold',minCellHeight:11,valign:'middle'},alternateRowStyles:{fillColor:[252,249,245]},
      columnStyles:{0:{cellWidth:57},1:{cellWidth:40},2:{cellWidth:44},3:{cellWidth:69},4:{cellWidth:usable-210}},
      head:[['Colaborador / etapa','Fin del contrato','Tiempo contractual','Horas cumplidas','Término por horas / revisión']],body,
      didParseCell(data){
        if(data.section!=='body')return;
        const r=report.rows[data.row.index];
        if(data.column.index===1){data.cell.styles.fontStyle='bold';if(r.validDates&&r.days<0)data.cell.styles.textColor=[144,45,50];}
        if(data.column.index===4&&r.issues.length)data.cell.styles.textColor=[144,45,50];
      },
      didDrawCell(data){
        if(data.section!=='body'||![2,3].includes(data.column.index))return;
        const r=report.rows[data.row.index],value=data.column.index===2?r.contractProgress:r.hoursProgress;
        const x=data.cell.x+3,y=data.cell.y+8.5,w=data.cell.width-6;
        doc.setFillColor(229,219,210);doc.roundedRect(x,y,w,2,1,1,'F');
        if(value!==null&&value>0){doc.setFillColor(...(data.column.index===2?accent:green));doc.roundedRect(x,y,Math.max(.1,w*value),2,Math.min(1,w*value/2),1,'F');}
      }
    });
    const pages=doc.internal.getNumberOfPages();
    for(let page=1;page<=pages;page++){
      doc.setPage(page);
      text(doc,'KJA  /  EQUIPO ACTIVO',margin,13,8,accent,true);
      text(doc,'Próximas finalizaciones de contrato',margin,24,19,ink,true);
      text(doc,lines(`Corte oficial: ${m.date(report.today)} · America/Lima · ${report.scopeLabel||'Todas las áreas'} · Orden: fin del contrato, de menor a mayor`,usable,8).slice(0,2),margin,30,8,muted);
      const cards=[['Activos',report.counts.active],['Fecha vencida',report.counts.overdue],['Finalizan en 30 días',report.counts.soon],['Requieren revisión',report.counts.review]],cw=(usable-9)/4;
      cards.forEach(([label,n],i)=>{const x=margin+i*(cw+3);doc.setFillColor(...cream);doc.roundedRect(x,36,cw,14,2,2,'F');text(doc,n,x+4,45,15,ink,true);text(doc,label,x+16,44.5,8,muted);});
      doc.setDrawColor(...line);doc.line(margin,height-25,width-margin,height-25);
      text(doc,lines(m.method,usable,7),margin,height-21,7,muted);
      text(doc,lines(m.caveat,usable,7),margin,height-13,7,muted);
      text(doc,'Uso interno · Terracota: tiempo transcurrido | Verde: horas cumplidas',margin,height-5,7,muted);
      text(doc,`${page} / ${pages}`,width-margin-12,height-5,8,muted);
    }
    return new Uint8Array(doc.output('arraybuffer'));
  }
  root.KJAContractPDF={build,load};
})(globalThis);

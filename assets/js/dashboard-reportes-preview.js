/* Ejemplos editoriales estáticos. Abrirlos no consulta datos de colaboradores. */
(function () {
  const root = document.getElementById('admin-reportes-section');
  const dialog = document.getElementById('reports-preview');
  if (!root || !dialog) return;
  const tabs = dialog.querySelector('[role="tablist"]');
  const panel = dialog.querySelector('[role="tabpanel"]');
  const person = name => '<span class="preview-person"><span class="preview-silhouette" aria-hidden="true"></span>' + name + '</span>';
  const badge = (text, tone = 'neutral') => '<span class="preview-state preview-state-' + tone + '">' + text + '</span>';
  const table = (headers, rows) => '<div class="preview-table-wrap"><table><thead><tr>' + headers.map(text => '<th scope="col">' + text + '</th>').join('') + '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map((cell, index) => (index ? '<td>' : '<th scope="row">') + cell + (index ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</tbody></table></div>';
  const people = [person('Alex Torres'), person('Sam Rivera'), person('Dani Flores')];
  const facebookPeople = ['Marketing', 'Clínica'].map((area, i) => '<span class="preview-identity">' + people[i] + '<small>' + area + '</small></span>');
  const summary = {
    title: 'Resumen de asistencia',
    headers: ['Colaborador', 'Puntuales', 'Tardanzas', 'Justificados', 'Faltas'],
    rows: [[people[0], '8', '1', '0', '1'], [people[1], '9', '0', '1', '0'], [people[2], '7', '1', '0', '2']],
    caption: 'Totales por colaborador para el período elegido. El archivo también incluye identidad, institución, área y observaciones.'
  };
  const schedules = {
    title: 'Horario semanal vigente',
    headers: ['Colaborador', 'Lunes', 'Miércoles', 'Viernes'],
    rows: people.map(name => [name, badge('08–13 · Virtual'), badge('08–13 · Presencial', 'success'), badge('08–13 · Virtual')]),
    caption: 'Horarios vigentes al descargar, con modalidad y franja horaria. El Excel incluye los siete días de la semana.'
  };
  const attendance = {
    title: 'Asistencia por fecha',
    headers: ['Colaborador', 'Lun 02', 'Mar 03', 'Mié 04', 'Jue 05', 'Vie 06'],
    rows: [[people[0], badge('P', 'success'), badge('T', 'warning'), badge('F', 'error'), badge('P', 'success'), badge('P', 'success')], [people[1], badge('P', 'success'), badge('J'), badge('P', 'success'), badge('P', 'success'), badge('P', 'success')], [people[2], badge('F', 'error'), badge('P', 'success'), badge('P', 'success'), badge('T', 'warning'), badge('P', 'success')]],
    caption: 'P · puntual, T · tardanza, J · justificado y F · falta. El Excel despliega los días del período y las horas válidas.'
  };
  const common = [{label:'Resumen', ...summary}, {label:'Horarios', ...schedules}, {label:'Asistencia', ...attendance}];
  // UTP usa el libro con la estética de Comparticiones de Facebook.
  const utpPeople = ['Marketing', 'Clínica', 'Ingeniería'].map((area, i) => '<span class="preview-identity">' + people[i] + '<small>' + area + '</small></span>');
  const utp = [{
    label:'Resumen',
    title:'Asistencia por colaborador',
    headers:['Colaborador / Área', 'Puntuales', 'Tardanzas', 'Faltas', 'Asistencia', 'Nivel'],
    rows:[[utpPeople[0], '18', '1', '0', '100 %', badge('Excelente', 'success')], [utpPeople[1], '15', '3', '2', '90 %', badge('Excelente', 'success')], [utpPeople[2], '11', '4', '5', '75 %', badge('Regular', 'warning')]],
    caption:'Indicadores del período (asistencia, puntualidad, tardanzas, faltas y horas válidas) y una fila por colaborador con DNI, ingreso y observaciones.'
  }, {
    label:'Asistencia mensual',
    title:'Un bloque por mes',
    headers:['Colaborador / Área', 'LU 02', 'MA 03', 'MI 04', 'JU 05', 'VI 06'],
    rows:[[utpPeople[0], badge('P', 'success'), badge('P', 'success'), badge('T', 'warning'), badge('P', 'success'), badge('P', 'success')], [utpPeople[1], badge('P', 'success'), badge('F', 'error'), badge('P', 'success'), badge('J'), badge('P', 'success')]],
    caption:'Días 1 a 31 con su inicial y totales por persona. P puntual · T tarde · F falta · J justificado.'
  }, {
    label:'Detalle diario',
    title:'Cada día con entrada y salida',
    headers:['Fecha', 'Colaborador / Área', 'Estado', 'Entrada', 'Salida', 'Horas'],
    rows:[['lun 02/11', utpPeople[0], badge('Puntual', 'success'), '07:55', '13:04', '5,0 h'], ['mar 03/11', utpPeople[1], badge('Falta', 'error'), '—', '—', '—'], ['mié 04/11', utpPeople[0], badge('Tardanza', 'warning'), '08:18', '13:06', '4,8 h']],
    caption:'Una fila por persona y día, con filtros. No lista los días no laborables.'
  }, {...schedules, label:'Horarios', caption:'Horario semanal vigente con lo presencial resaltado y el conteo de días presenciales por persona.'}];
  const examples = {
    xlsx: [{
      label:'Marcaciones',
      title:'Entrada y salida, fecha por fecha',
      headers:['Colaborador / área', 'Horario', 'Ingreso', 'Estado', 'Salida'],
      rows:[[people[0] + '<small>Marketing</small>', '08–13', '07:58', badge('Normal', 'success'), '13:02'], [people[1] + '<small>Clínica</small>', '08–13', '08:14', badge('Tardanza', 'warning'), '13:05'], [people[2] + '<small>Ingeniería</small>', '08–13', '—', badge('No marcó', 'error'), '—']],
      caption:'Ejemplo de un día. Para varias fechas, cada día ocupa una columna con ingreso, salida y estado.'
    }],
    pending: [{
      label:'Pendientes',
      title:'Qué falta resolver en cada jornada',
      headers:['Colaborador', 'Estado', 'Pendientes', 'Entrada', 'Salida'],
      rows:[[people[0], badge('Incompleta', 'error'), 'Salida sin registrar', '07:58', '—'], [people[2], badge('Sin entrada', 'error'), 'Entrada sin registrar', '—', '—']],
      caption:'Incluye únicamente jornadas en rojo. Al elegir varias fechas, agrega la fecha y agrupa los casos de cada colaborador.'
    }],
    entregables: [{
      label:'Por área',
      title:'Entrada, RPE, Facebook y salida por área',
      headers:['Área', 'Entrada', 'RPE', 'Facebook', 'Salida', 'Total'],
      rows:[['Marketing', badge('100 %', 'success'), badge('92 %', 'success'), badge('88 %', 'warning'), badge('96 %', 'success'), badge('94 %', 'success')], ['Clínica', badge('95 %', 'success'), badge('80 %', 'warning'), badge('75 %', 'warning'), badge('90 %', 'success'), badge('85 %', 'warning')], ['Ingeniería', badge('90 %', 'success'), badge('60 %', 'error'), badge('55 %', 'error'), badge('70 %', 'warning'), badge('69 %', 'error')]],
      caption:'Porcentaje cumplido de cada entregable, ordenado de menor a mayor. Incluye tardanzas, pendientes y una fila de total.'
    }, {
      label:'Por colaborador',
      title:'Quién cumple cada entregable',
      headers:['Colaborador', 'Entrada', 'RPE', 'Facebook', 'Salida', 'Último pendiente'],
      rows:[[people[0] + '<small>Marketing</small>', badge('100 %', 'success'), badge('100 %', 'success'), badge('90 %', 'success'), badge('100 %', 'success'), '—'], [people[2] + '<small>Ingeniería</small>', badge('80 %', 'warning'), badge('50 %', 'error'), badge('40 %', 'error'), badge('75 %', 'warning'), '27/11 · RPE, Facebook']],
      caption:'Agrupado por área, de menor a mayor cumplimiento. Muestra días evaluados, tardanzas, pendientes y el último día con faltantes.'
    }, {
      label:'Detalle',
      title:'Cada día, entregable por entregable',
      headers:['Fecha', 'Colaborador', 'Entrada', 'RPE', 'Facebook', 'Salida'],
      rows:[['Lun 02', people[0], badge('Puntual · 07:58', 'success'), badge('Entregado', 'success'), badge('Cumplido', 'success'), badge('Registrada · 13:02', 'success')], ['Lun 02', people[1], badge('Tardanza · 08:14', 'warning'), badge('Entregado', 'success'), badge('Pendiente', 'error'), badge('Registrada · 13:05', 'success')], ['Lun 02', people[2], badge('Sin entrada', 'error'), badge('Pendiente', 'error'), badge('En plazo'), '—']],
      caption:'Una fila por colaborador y día. Puede acotarse a los días con pendientes. Lo de hoy figura en plazo y no se cuenta como incumplido.'
    }],
    // Faltas: el mismo libro de UTP, solo con quienes registran faltas (aquí, sin la primera persona).
    faltas: utp.map((sheet, index) => ({...sheet, rows:sheet.rows.filter(row => !String(row[0]).includes('Alex') && !String(row[1]).includes('Alex')), caption:index === 0 ? 'Solo colaboradores con al menos una falta en el período, con sus indicadores y observaciones.' : sheet.caption})),
    utp,
    individual: [utp[0], utp[1], {
      ...utp[2],
      headers:['Fecha', 'Colaborador / Área', 'Estado', 'Entrada', 'Salida', 'Evidencias'],
      rows:[['lun 02/11', utpPeople[0], badge('Puntual', 'success'), '07:55', '13:04', 'Foto de entrada · RPE · Facebook (5)'], ['mar 03/11', utpPeople[1], badge('Falta', 'error'), '—', '—', '—'], ['mié 04/11', utpPeople[0], badge('Tardanza', 'warning'), '08:18', '13:06', 'Foto de entrada · RPE']],
      caption:'Una fila por persona y día con los archivos subidos (foto de entrada, RPE, Facebook y salida). Subir un archivo no implica aprobación.'
    }, utp[3], {
      label:'PDF · evidencias',
      title:'Detalle de asistencia y entregas',
      evidence:true,
      caption:'El PDF presenta el detalle y los enlaces a evidencias disponibles. El Excel incluye Resumen, Asistencia mensual, Detalle diario y Horarios.'
    }],
    facebook: [{
      label:'Por área',
      title:'Cumplimiento de comparticiones',
      headers:['Área', 'Colaboradores', 'Cumplidas', 'Pendientes', 'Cumplimiento'],
      rows:[['Marketing', '5', '22', '3', badge('88 %', 'success')], ['Clínica', '4', '16', '4', badge('80 %', 'success')]],
      caption:'Ejemplo de la vista por área. El reporte incluye todas las áreas para el período seleccionado.'
    }, {
      label:'Por persona',
      title:'Resultados de cada colaborador',
      headers:['Colaborador / Área', 'Con evidencia', 'Sin evidencia', 'Cumplimiento'],
      rows:[[facebookPeople[0], '4', '1', badge('80 %', 'success')], [facebookPeople[1], '3', '2', badge('60 %', 'warning')]],
      caption:'Permite comparar resultados individuales dentro del período seleccionado.'
    }, {
      label:'Revisión diaria',
      title:'Comparticiones por fecha',
      headers:['Colaborador / Área', 'Lun 02', 'Mar 03', 'Mié 04'],
      rows:[[facebookPeople[0], badge('Sí', 'success'), badge('No', 'error'), badge('Sí', 'success')], [facebookPeople[1], badge('Sí', 'success'), badge('Sí', 'success'), badge('No aplica')]],
      caption:'La matriz diaria distingue cumplimiento, pendientes y fechas sin evaluación.'
    }]
  };
  let currentType;
  let trigger;
  function select(index) {
    const example = examples[currentType][index];
    tabs.querySelectorAll('[role="tab"]').forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(index === i));
      tab.tabIndex = index === i ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', 'report-example-tab-' + index);
    const content = example.evidence
      ? '<div class="preview-evidence"><div><h4>' + people[0] + '</h4><p>04 noviembre · Ingreso puntual</p><dl><dt>Entrada</dt><dd>07:58</dd><dt>Salida</dt><dd>13:02</dd><dt>Entregas</dt><dd>RPE y comparticiones completos</dd></dl></div><div class="preview-photo"><span class="preview-silhouette" aria-hidden="true"></span><span>Foto de entrada · ejemplo</span></div></div>'
      : table(example.headers, example.rows);
    panel.innerHTML = '<div class="preview-sheet"><header><span>KJA</span><div><h4>' + example.title + '</h4><p>Noviembre 2026 · Datos ficticios</p></div></header>' + content + '</div>';
    dialog.querySelector('#reports-preview-caption').textContent = example.caption;
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-preview]');
    if (!button || !APP.access.acceso_panel || button.closest('article').hidden) return;
    currentType = button.dataset.preview;
    trigger = button;
    const card = button.closest('article');
    dialog.querySelector('h3').textContent = card.querySelector('h3').textContent;
    dialog.querySelector('#reports-preview-goal').textContent = card.querySelector('.report-copy p').textContent;
    tabs.innerHTML = examples[currentType].map((sheet, i) => '<button type="button" role="tab" id="report-example-tab-' + i + '" aria-controls="reports-preview-panel" data-sheet="' + i + '">' + sheet.label + '</button>').join('');
    select(0);
    dialog.showModal();
    dialog.querySelector('[data-preview-close]').focus();
  });
  tabs.onclick = event => {
    const tab = event.target.closest('[data-sheet]');
    if (tab) select(Number(tab.dataset.sheet));
  };
  tabs.onkeydown = event => {
    const options = [...tabs.querySelectorAll('button')];
    let index = options.indexOf(document.activeElement);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = options.length - 1;
    else index = (index + (event.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
    select(index);
    options[index].focus();
  };
  dialog.querySelector('[data-preview-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', event => { if (event.target === dialog) {
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  }});
  dialog.addEventListener('close', () => {
    if (!root.hidden && !document.querySelector('dialog[open]')) trigger?.focus();
  });
  dialog.querySelector('#reports-preview-configure').onclick = () => {
    dialog.close();
    root.querySelector('[data-report="' + currentType + '"]').click();
  };
})();

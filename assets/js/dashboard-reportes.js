/* Catálogo de descargas de Gestión. Cada archivo se prepara con la sesión vigente.
   Todos los reportes eligen el período en el mismo modal (Un día, Una semana o Fechas exactas con calendario):
   Marcaciones, Pendientes y Entregables son archivos propios del modal; el resto le entrega su lógica con open(type, spec). */
(function () {
  const root = document.getElementById('admin-reportes-section');
  if (!root) return;
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  // Reportes que consultan datos de todo el equipo: solo Dirección.
  const DIRECTION_ONLY = ['xlsx', 'pending', 'facebook', 'entregables', 'contratos'];
  // Archivos que el modal de Seguimiento ya sabe preparar por sí mismo.
  const SEGUIMIENTO_MODAL = ['xlsx', 'pending', 'entregables'];

  function render() {
    for (const button of root.querySelectorAll('[data-report]')) {
      const restricted = DIRECTION_ONLY.includes(button.dataset.report);
      (button.closest('[data-report-card]') || button).hidden = restricted && APP.access.rol !== 'direccion';
    }
  }

  function utpPresencial(person) {
    const name = String(person.institucion || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    const utp = /\butp\b|universidad tecnologica del peru/.test(name);
    const schedule = person.horario_vigente || person.horario_semanal || {};
    return person.activo && utp && /\blima centro\b/.test(name) && Object.values(schedule).some(day => day?.mod === 'presencial');
  }

  async function directory(type) {
    const team = await db.rpc('dash_admin_equipo', {p_incluir_inactivos: type !== 'utp'});
    if (team.error || !Array.isArray(team.data?.personas) || !team.data.ok) throw Error('No se pudo consultar el directorio.');
    if (!['utp', 'individual'].includes(type)) return team.data.personas;
    const result = await db.rpc('dash_admin_instituciones');
    if (result.error || !result.data?.ok || !Array.isArray(result.data.personas)) throw Error('No se pudieron verificar las instituciones.');
    const institutions = new Map(result.data.personas.map(person => [String(person.id), person.institucion]));
    const people = team.data.personas.map(person => ({...person, institucion: institutions.get(String(person.id)) ?? person.institucion}));
    return type === 'utp' ? people.filter(utpPresencial) : people;
  }

  function permitted(type) {
    return APP.access.acceso_panel && (!DIRECTION_ONLY.includes(type) || APP.access.rol === 'direccion');
  }

  const empty = message => Object.assign(Error(message), {code: 'EMPTY'});

  // Título y alcance del Excel de asistencia de cada reporte.
  const BRANDED = {
    utp: {title: 'UTP Lima Centro · presencial', scope: 'Sede UTP Lima Centro · '},
    faltas: {title: 'Colaboradores con faltas', scope: 'Solo quienes registran faltas · '},
    individual: {title: 'Asistencia y evidencias', scope: 'Colaboradores seleccionados · ', evidence: true}
  };

  // Faltas, UTP y Asistencia y evidencias reutilizan la consulta de asistencia de cada colaborador.
  function attendanceRun(type) {
    return async ({from, to, format, people: selected, progress, isCurrent}) => {
      const range = KJAAttendanceReport.period(from, to, isoLima());
      progress('Consultando colaboradores…');
      const people = type === 'individual' ? selected : await directory(type);
      if (!isCurrent()) return null;
      if (!people.length) throw empty(type === 'individual' ? 'Selecciona al menos un colaborador.' : 'No hay colaboradores que cumplan los criterios del reporte.');
      const bundle = await collectAttendanceReport(people, range, (message, info) => { if (isCurrent()) progress(message, info); }, {signFiles: format === 'pdf', isCurrent});
      if (!isCurrent() || !bundle) return null;
      if (type === 'faltas') bundle.reports = bundle.reports.filter(report => report.totals.faltas > 0);
      if (!bundle.reports.length) throw empty(type === 'faltas' ? 'No se registraron faltas en el período elegido.' : 'No hay asistencia registrada en el período elegido.');
      const detail = bundle.reports.length + (bundle.reports.length === 1 ? ' colaborador' : ' colaboradores');
      if (format === 'pdf') {
        await KJAFacebookPDF.load();
        if (!isCurrent()) return null;
        const name = 'KJA_Asistencia_evidencias_' + range.from + '_' + range.to + '.pdf';
        buildFocusedAttendancePdf(bundle).save(name);
        return {saved: true, name, detail};
      }
      // Los tres usan el diseño de Comparticiones de Facebook; Asistencia y evidencias agrega sus archivos al Detalle diario.
      const book = BRANDED[type];
      const content = KJAAttendanceBrandExcel.build(bundle, {title: book.title, scope: book.scope + detail, today: isoLima(), evidence: book.evidence});
      return {content, type: XLSX, name: 'KJA_' + type + '_' + range.from + '_' + range.to + '.xlsx', detail};
    };
  }

  async function facebookRun({from, to, format, progress, isCurrent}) {
    const range = KJAAttendanceReport.period(from, to, isoLima());
    KJAFacebookReport.days(range.from, range.to);
    progress('Consultando las comparticiones del período…');
    const result = await db.rpc('dash_reporte_facebook', {p_desde: range.from, p_hasta: range.to});
    if (!isCurrent()) return null;
    if (result.error || !Array.isArray(result.data?.filas)) throw Error('No se pudo consultar el reporte de Facebook. Reintenta la descarga.');
    const data = result.data;
    const groups = KJAFacebookReport.matrix(data.filas, range.from, range.to);
    if (!groups.length) throw empty('No hay registros de Facebook en el período elegido.');
    const meta = {...data, desde: range.from, hasta: range.to, view: 'area', area: '', provisional: data.provisional === true || range.to === (data.hoy || isoLima()) || data.filas.some(row => row.estado === 'en_plazo')};
    if (format === 'pdf') await KJAFacebookPDF.load();
    if (!isCurrent()) return null;
    const bytes = format === 'pdf' ? KJAFacebookPDF.build(groups, meta) : KJAFacebookExcel.build(groups, meta);
    return {content: bytes, type: format === 'pdf' ? 'application/pdf' : XLSX, name: 'KJA_facebook_' + range.from + '_' + range.to + '.' + format, detail: 'Todas las áreas'};
  }

  const SPECS = {
    faltas: {scope: 'Colaboradores con faltas', note: 'Asistencia de quienes registran faltas en el período', icon: 'people', run: attendanceRun('faltas'), loading: 'Estamos revisando la asistencia del equipo en el período seleccionado.'},
    utp: {scope: 'UTP Lima Centro · presencial', note: 'Colaboradores activos con días presenciales en su horario vigente', icon: 'people', run: attendanceRun('utp'), loading: 'Estamos reuniendo la asistencia de los colaboradores de la sede.'},
    individual: {formats: ['xlsx', 'pdf'], people: () => directory('individual'), run: attendanceRun('individual'), loading: 'Estamos reuniendo la asistencia y las evidencias de los colaboradores seleccionados.'},
    facebook: {scope: 'Todas las áreas', note: 'Cumplimiento por área, persona y fecha', formats: ['xlsx', 'pdf'], maxDays: 93, run: facebookRun, loading: 'Estamos reuniendo las comparticiones del período seleccionado.'}
  };

  root.addEventListener('click', event => {
    const button = event.target.closest('[data-report]');
    if (!button || !permitted(button.dataset.report)) return;
    const type = button.dataset.report;
    if (type === 'contratos') { void window.KJAContractExport.open(button); return; }
    if (SEGUIMIENTO_MODAL.includes(type)) { window.KJASeguimiento.openReport(type); return; }
    const spec = SPECS[type];
    if (!spec) return;
    const title = button.closest('article').querySelector('h3').textContent;
    const opened = window.KJASeguimiento?.openReport(type, {...spec, title, allowed: () => permitted(type) && APP.view === 'gestion' && APP.adminSection === 'reportes'});
    if (!opened && typeof toast === 'function') toast('No se pudo abrir el reporte. Recarga el panel.', true);
  });
  window.KJAReportes = {render};
})();

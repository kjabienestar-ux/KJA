/* Catálogo de descargas de Gestión. Cada archivo se prepara con la sesión vigente. */
(function () {
  const root = document.getElementById('admin-reportes-section');
  if (!root) return;
  const dialog = root.querySelector('#reports-period');
  const form = dialog.querySelector('form');
  const status = form.querySelector('#reports-download-status');
  let generation = 0;
  let selectedReport;
  let reportPeople = [];
  const config = form.querySelector('.reports-config');

  function render() {
    for (const button of root.querySelectorAll('[data-report]')) {
      const restricted = ['xlsx', 'pending', 'facebook'].includes(button.dataset.report);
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
    return APP.access.acceso_panel && (!['xlsx', 'pending', 'facebook'].includes(type) || APP.access.rol === 'direccion');
  }

  function syncSelection() {
    form.querySelector('#reports-selection-status').textContent = form.elements.people.selectedOptions.length + ' seleccionados';
  }

  async function openPeriod(button) {
    const run = ++generation;
    const owner = APP.sessionUid;
    selectedReport = button.dataset.report;
    const type = selectedReport;
    const today = isoLima();
    config.disabled = false;
    reportPeople = [];
    for (const field of [form.elements.from, form.elements.to]) {
      field.min = '2020-01-01';
      field.max = today;
    }
    form.elements.from.value = today.slice(0, 7) + '-01';
    form.elements.to.value = today;
    form.elements.format.value = 'xlsx';
    form.querySelector('#reports-format-label').hidden = !['individual', 'facebook'].includes(type);
    form.querySelector('#reports-person-picker').hidden = type !== 'individual';
    dialog.querySelector('h3').textContent = button.closest('article').querySelector('h3').textContent;
    status.textContent = '';
    const submit = form.querySelector('[type="submit"]');
    submit.textContent = 'Descargar Excel';
    submit.disabled = type === 'individual';
    dialog.showModal();
    form.elements.from.focus();
    if (type !== 'individual') return;
    form.elements.people.replaceChildren();
    form.querySelector('#reports-selection-status').textContent = 'Cargando colaboradores…';
    try {
      const people = await directory(type);
      if (run !== generation || owner !== APP.sessionUid || !dialog.open || !permitted(type)) return;
      reportPeople = people;
      for (const person of people) {
        const option = document.createElement('option');
        option.value = String(person.id);
        option.textContent = person.nombre + ' · ' + (person.area || 'Sin área');
        form.elements.people.append(option);
      }
      syncSelection();
      submit.disabled = !people.length;
      if (!people.length) status.textContent = 'No hay colaboradores disponibles.';
    } catch (error) {
      if (run === generation && dialog.open) status.textContent = error.message;
    }
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('[data-report]');
    if (!button || !permitted(button.dataset.report)) return;
    const type = button.dataset.report;
    if (['xlsx', 'pending'].includes(type)) window.KJASeguimiento.openReport(type);
    else void openPeriod(button);
  });
  form.elements.format.onchange = () => {
    form.querySelector('[type="submit"]').textContent = form.elements.format.value === 'pdf' ? 'Descargar PDF' : 'Descargar Excel';
  };
  form.elements.people.onchange = syncSelection;
  form.querySelector('#reports-select-all').onclick = () => {
    for (const option of form.elements.people.options) option.selected = true;
    syncSelection();
  };
  function saveFile(bytes, format, name) {
    const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const url = URL.createObjectURL(new Blob([bytes], {type: mime}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name + '.' + format;
    form.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function facebookFile(range, format, current) {
    KJAFacebookReport.days(range.from, range.to);
    const result = await db.rpc('dash_reporte_facebook', {p_desde:range.from, p_hasta:range.to});
    if (!current()) return;
    if (result.error || !Array.isArray(result.data?.filas)) throw Error('No se pudo consultar el reporte de Facebook. Reintenta la descarga.');
    const data = result.data;
    const groups = KJAFacebookReport.matrix(data.filas, range.from, range.to);
    if (!groups.length) throw Error('No hay registros de Facebook en el período elegido.');
    const meta = {...data, desde:range.from, hasta:range.to, view:'area', area:'', provisional:data.provisional === true || range.to === (data.hoy || isoLima()) || data.filas.some(row => row.estado === 'en_plazo')};
    if (format === 'pdf') await KJAFacebookPDF.load();
    if (!current()) return;
    const bytes = format === 'pdf' ? KJAFacebookPDF.build(groups, meta) : KJAFacebookExcel.build(groups, meta);
    saveFile(bytes, format, 'KJA_facebook_' + range.from + '_' + range.to);
  }
  form.querySelector('[data-close]').onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit.disabled) return;
    const run = ++generation, owner = APP.sessionUid, role = APP.access.rol, type = selectedReport;
    const format = ['individual', 'facebook'].includes(type) ? form.elements.format.value : 'xlsx';
    const selectedIds = new Set([...form.elements.people.selectedOptions].map(option => option.value));
    const current = () => dialog.open && run === generation && owner === APP.sessionUid && role === APP.access.rol && permitted(type) && APP.view === 'gestion' && APP.adminSection === 'reportes';
    try {
      submit.disabled = true;
      config.disabled = true;
      const range = KJAAttendanceReport.period(form.elements.from.value, form.elements.to.value, isoLima());
      if (type === 'facebook') {
        status.textContent = 'Preparando el reporte de Facebook…';
        await facebookFile(range, format, current);
        if (current()) status.textContent = 'Reporte generado · Todas las áreas.';
        return;
      }
      status.textContent = 'Consultando colaboradores…';
      const people = type === 'individual' ? reportPeople.filter(person => selectedIds.has(String(person.id))) : await directory(type);
      if (!current()) return;
      if (!people.length) throw Error(type === 'individual' ? 'Selecciona al menos un colaborador.' : 'No hay colaboradores que cumplan los criterios del reporte.');
      const bundle = await collectAttendanceReport(people, range, message => { if (current()) status.textContent = message; }, {signFiles:format === 'pdf', isCurrent:current});
      if (!current()) return;
      if (type === 'faltas') bundle.reports = bundle.reports.filter(report => report.totals.faltas > 0);
      if (!bundle.reports.length) throw Error('No se registraron faltas en el período elegido.');
      if (format === 'pdf') {
        await KJAFacebookPDF.load();
        if (!current()) return;
        buildFocusedAttendancePdf(bundle).save('KJA_Asistencia_evidencias_' + range.from + '_' + range.to + '.pdf');
      } else saveFile(KJAInternExcel.buildFocused(bundle), format, 'KJA_' + type + '_' + range.from + '_' + range.to);
      status.textContent = (format === 'pdf' ? 'PDF' : 'Excel') + ' generado · ' + bundle.reports.length + ' colaboradores.';
    } catch (error) {
      if (current()) status.textContent = error.message || 'No se pudo preparar el reporte.';
    } finally {
      if (current()) {
        submit.disabled = false;
        config.disabled = false;
      }
    }
  };
  window.KJAReportes = {render};
})();

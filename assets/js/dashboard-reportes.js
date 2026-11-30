/* Catálogo de descargas de Gestión. Cada archivo se prepara con la sesión vigente. */
(function () {
  const root = document.getElementById('admin-reportes-section');
  if (!root) return;
  const dialog = root.querySelector('dialog');
  const form = dialog.querySelector('form');
  const status = form.querySelector('[role="status"]');
  let generation = 0;
  let selectedReport;

  function render() {
    for (const button of root.querySelectorAll('[data-report]')) {
      const restricted = ['xlsx', 'csv', 'pending', 'facebook', 'control'].includes(button.dataset.report);
      (button.closest('article') || button).hidden = restricted && APP.access.rol !== 'direccion';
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
    if (type !== 'utp') return team.data.personas;
    const result = await db.rpc('dash_admin_instituciones');
    if (result.error || !result.data?.ok || !Array.isArray(result.data.personas)) throw Error('No se pudieron verificar las instituciones.');
    const institutions = new Map(result.data.personas.map(person => [String(person.id), person.institucion]));
    return team.data.personas.map(person => ({...person, institucion: institutions.get(String(person.id)) ?? person.institucion})).filter(utpPresencial);
  }

  function openPeriod(button) {
    generation++;
    selectedReport = button.dataset.report;
    const today = isoLima();
    for (const field of [form.elements.from, form.elements.to]) {
      field.min = '2020-01-01';
      field.max = today;
    }
    form.elements.from.value = today.slice(0, 7) + '-01';
    form.elements.to.value = today;
    dialog.querySelector('h3').textContent = button.closest('article').querySelector('h3').textContent;
    status.textContent = '';
    form.querySelector('.admin-primary-action').disabled = false;
    dialog.showModal();
  }

  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-report]');
    if (!button || !APP.access.acceso_panel) return;
    const type = button.dataset.report;
    if (type === 'individual') {
      await showAdminSection('colaboradores');
      if (APP.adminSection === 'colaboradores') peopleSwitchTab('informes');
    } else if (type === 'facebook' || type === 'control') await showAdminSection(type);
    else if (type === 'utp' || type === 'faltas') openPeriod(button);
    else window.KJASeguimiento.openReport(type);
  });
  form.querySelector('[data-close]').onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('.admin-primary-action');
    if (submit.disabled) return;
    const run = ++generation, owner = APP.sessionUid, role = APP.access.rol, type = selectedReport;
    const current = () => dialog.open && run === generation && owner === APP.sessionUid && role === APP.access.rol && APP.access.acceso_panel && APP.view === 'gestion' && APP.adminSection === 'reportes';
    try {
      submit.disabled = true;
      const range = KJAAttendanceReport.period(form.elements.from.value, form.elements.to.value, isoLima());
      status.textContent = 'Consultando colaboradores…';
      const people = await directory(type);
      if (!current()) return;
      if (!people.length) throw Error('No hay colaboradores que cumplan los criterios del reporte.');
      const bundle = await collectAttendanceReport(people, range, message => { if (current()) status.textContent = message; }, {signFiles:false, isCurrent:current});
      if (!current()) return;
      if (type === 'faltas') bundle.reports = bundle.reports.filter(report => report.totals.faltas > 0);
      if (!bundle.reports.length) throw Error('No se registraron faltas en el período elegido.');
      const bytes = KJAInternExcel.buildFocused(bundle);
      const url = URL.createObjectURL(new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'KJA_' + type + '_' + range.from + '_' + range.to + '.xlsx';
      form.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = 'Excel generado · ' + bundle.reports.length + ' colaboradores.';
    } catch (error) {
      if (current()) status.textContent = error.message || 'No se pudo preparar el reporte.';
    } finally {
      if (current()) submit.disabled = false;
    }
  };
  window.KJAReportes = {render};
})();

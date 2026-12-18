(function (root) {
  'use strict';

  const element = name => document.getElementById('retirement-' + name);
  const dialog = element('dialog');
  if (!dialog) return;

  const panel = element('panel');
  const reminder = element('reminder');
  const review = element('review');
  const retry = element('retry');
  const next = element('next');
  const close = element('close');
  const field = element('confirm-input');
  const seen = new Set();
  const numbers = new Intl.NumberFormat('es-PE');
  const megabytes = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
  const dates = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  let client, account, state, pending, timer, plan, step, previewRequest = 0, working = false;

  const range = data => dates.formatRange(new Date(data.from), new Date(data.to));
  const size = bytes => megabytes.format(bytes / 1000000) + ' MB';
  const visible = () => !panel.hidden && panel.getClientRects().length > 0;
  const reminderContext = () => visible() || document.getElementById('admin-overview-section')?.getClientRects().length > 0;

  function updateState(label, tone) {
    const indicator = element('state');
    indicator.textContent = label;
    indicator.dataset.tone = tone;
  }

  async function call(action, values = {}) {
    const { data, error } = await client.functions.invoke('retiro-evidencias', { body: { action, ...values } });
    if (!error && data) return data;
    let message;
    try { message = (await error?.context?.json())?.error; } catch { /* Respuesta no disponible. */ }
    throw new Error(message || 'No se pudo consultar el retiro de evidencias. Inténtalo nuevamente.');
  }

  function renderStatus(data) {
    state = data;
    reminder.checked = data.enabled;
    reminder.disabled = false;
    review.hidden = !data.available;
    review.textContent = data.job ? 'Continuar retiro' : 'Revisar retiro';
    retry.hidden = true;
    updateState(data.available ? 'Disponible' : data.open ? 'Al día' : 'Fuera de ventana',
      data.available ? 'ready' : data.open ? 'done' : 'neutral');
    element('range-label').textContent = data.available ? 'Rango pendiente' : 'Próximo retiro';
    element('status').textContent = data.available
      ? range(data.job || data)
      : data.open ? 'Ya se completó el retiro de este fin de semana.'
        : 'El próximo viernes se habilita la revisión.';

    clearTimeout(timer);
    timer = setTimeout(() => {
      review.hidden = true;
      if (reminderContext()) void load(client, account);
    }, Number(data.dayMs) + 1000);
    maybeRemind();
  }

  function maybeRemind() {
    if (!state?.enabled || !state.available || !reminderContext() || document.hidden) return;
    if ([...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some(node => node.getClientRects().length > 0)) return;
    const key = `kja-retiro-aviso:${account}`;
    const week = state.to;
    try { if (localStorage.getItem(key) === week) return; } catch { /* Navegador sin almacenamiento. */ }
    if (seen.has(key + week)) return;
    seen.add(key + week);
    try { localStorage.setItem(key, week); } catch { /* Navegador sin almacenamiento. */ }
    show('reminder', 'Retiro de evidencias pendiente',
      `Rango para revisar: ${range(state.job || state)}.`, 'Ver archivos del lote');
  }

  function load(db, user) {
    if (!user) return;
    if (client === db && account === user && pending) return pending;
    client = db;
    account = user;
    panel.hidden = false;
    reminder.disabled = true;
    pending = call('status').then(data => {
      if (account === user) renderStatus(data);
    }).catch(error => {
      if (account !== user) return;
      state = null;
      reminder.disabled = true;
      review.hidden = true;
      retry.hidden = false;
      element('range-label').textContent = 'Disponibilidad del retiro';
      updateState('Sin confirmar', 'error');
      element('status').textContent = error.message;
    }).finally(() => { if (account === user) pending = null; });
    return pending;
  }

  function show(stage, title, detail, button) {
    step = stage;
    dialog.dataset.stage = stage;
    element('title').textContent = title;
    element('detail').textContent = detail;
    const stepLabel = element('step');
    stepLabel.textContent = stage === 'preview' ? 'Paso 1 de 2' : stage === 'confirm' ? 'Paso 2 de 2' : '';
    stepLabel.hidden = !stepLabel.textContent;
    element('scope').hidden = stage !== 'preview' && stage !== 'confirm';
    element('summary').hidden = stage !== 'preview' || !plan || remainingFiles(plan) < 1;
    element('confirm-label').hidden = stage !== 'confirm';
    field.value = '';
    next.hidden = !button;
    next.textContent = button || '';
    next.dataset.destructive = String(stage === 'confirm');
    next.disabled = stage === 'confirm';
    close.disabled = stage === 'running';
    close.textContent = stage === 'preview' || stage === 'confirm' ? 'Cancelar' : 'Cerrar';
    if (!dialog.open) dialog.showModal();
    if (stage === 'confirm') field.focus();
    else element('title').focus();
  }

  const remainingFiles = data => data.count - (data.retired || 0) - (data.skipped || 0);

  async function preview() {
    const request = ++previewRequest;
    show('loading', 'Vista previa del retiro', 'Consultando los archivos y su tamaño…');
    plan = null;
    try {
      const data = await call('preview');
      if (!dialog.open || request !== previewRequest) return;
      plan = data;
      const remaining = remainingFiles(data);
      element('summary-range').textContent = range(data);
      element('summary-count').textContent = numbers.format(remaining);
      element('summary-size').textContent = size(data.pendingBytes ?? data.bytes);
      show('preview', data.id ? 'Continuar retiro' : 'Vista previa del retiro',
        remaining ? 'Archivos vinculados a entradas y entregas de asistencia.'
          : `No hay archivos pendientes para ${range(data)}.`,
        remaining || data.id ? 'Continuar' : null);
    } catch (error) {
      if (dialog.open && request === previewRequest) show('error', 'Vista previa no disponible', error.message);
      void load(client, account);
    }
  }

  async function retire(confirmation) {
    const selected = plan;
    working = true;
    show('running', 'Retirando evidencias', 'Preparando el lote confirmado…');
    try {
      let result = selected.id ? selected : await call('start', { token: selected.token, confirmation });
      do {
        const batch = await call('batch', { id: result.id });
        if (batch.busy) throw new Error('Hay otro turno en curso. Espera un minuto y vuelve a abrir el lote.');
        if (batch.incomplete) throw new Error('Storage dejó archivos pendientes. Abre el lote nuevamente para continuar.');
        result = batch;
        element('detail').textContent = `${numbers.format(result.retired)} de ${numbers.format(result.count)} archivos retirados.`;
      } while (!result.done);
      let summary = `${numbers.format(result.retired)} archivos retirados · ${size(result.freed)} liberados.`;
      if (!result.advanced) summary += ' El corte sigue pendiente. Revisa el rango de nuevo para comprobar los archivos que cambiaron.';
      if (result.skipped) summary += ` ${numbers.format(result.skipped)} archivos se omitieron durante el retiro.`;
      show('done', result.advanced ? 'Retiro completado' : 'Retiro pendiente de revisión', summary);
    } catch (error) {
      show('error', 'Retiro pendiente', error.message);
    } finally {
      working = false;
      void load(client, account);
    }
  }

  reminder.addEventListener('change', async () => {
    const latest = state;
    reminder.disabled = true;
    try {
      renderStatus(await call('settings', { enabled: reminder.checked }));
    } catch (error) {
      reminder.checked = latest?.enabled === true;
      reminder.disabled = false;
      element('status').textContent = error.message;
    }
  });
  review.addEventListener('click', preview);
  retry.addEventListener('click', () => load(client, account));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (working) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (!dialog.open) {
      previewRequest++;
      step = null;
      plan = null;
    }
  });
  field.addEventListener('input', () => { next.disabled = field.value.trim() !== 'ELIMINAR'; });
  next.addEventListener('click', () => {
    if (step === 'reminder') void preview();
    else if (step === 'preview') show('confirm', '¿Eliminar las evidencias sin respaldo?',
      `El retiro de ${range(plan)} es definitivo y se hará sin respaldo.`, 'Eliminar sin respaldo');
    else if (step === 'confirm' && field.value.trim() === 'ELIMINAR') void retire(field.value.trim());
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && reminderContext() && !working) void load(client, account);
  });
  root.KJAEvidenceRetirement = { load, refresh: () => load(client, account) };
})(window);

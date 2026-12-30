(() => {
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') return;

  dialog.className = 'engineering-contact-dialog';
  dialog.setAttribute('aria-labelledby', 'engineering-contact-title');
  dialog.setAttribute('aria-describedby', 'engineering-contact-description');
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="engineering-contact-title">Contactar a Ingeniería</h2>
      <p id="engineering-contact-description">Horario habitual de atención · Hora de Perú</p>
      <ul class="engineering-contact-list">
        <li class="engineering-contact-hours">
          <h3>Wilson</h3>
          <dl>
            <div><dt>Lunes a viernes</dt><dd>07:00–09:00 y 13:00–15:00</dd></div>
            <div><dt>Sábados</dt><dd>08:00–13:00</dd></div>
          </dl>
          <a href="https://wa.me/51940369334" target="_blank" rel="noopener" aria-label="WhatsApp de Wilson, 940 369 334">WhatsApp · 940 369 334 <span aria-hidden="true">↗</span></a>
        </li>
        <li class="engineering-contact-hours">
          <h3>Dayana</h3>
          <dl>
            <div><dt>Lunes a jueves</dt><dd>08:00–13:00</dd></div>
          </dl>
          <a href="https://wa.me/51957199287" target="_blank" rel="noopener" aria-label="WhatsApp de Dayana, 957 199 287">WhatsApp · 957 199 287 <span aria-hidden="true">↗</span></a>
        </li>
      </ul>
      <footer><button type="submit" autofocus>Cerrar</button></footer>
    </form>`;
  document.body.append(dialog);

  document.addEventListener('click', event => {
    if (!event.target.closest('[data-engineering-contact]')) return;
    event.preventDefault();
    if (!dialog.open) dialog.showModal();
  });

  dialog.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => dialog.close());
  });

  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
      dialog.close();
    }
  });
})();

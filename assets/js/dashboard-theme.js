(() => {
  const storageKey = 'kja-dashboard-theme';
  const supportedThemes = new Set(['dark', 'light']);
  const root = document.documentElement;
  const buttons = Array.from(document.querySelectorAll('[data-theme-choice]'));
  const themeToggles = Array.from(document.querySelectorAll('[data-theme-toggle]'));
  const feedback = document.getElementById('theme-switcher-feedback');
  const themeColor = document.querySelector('meta[name="theme-color"]');

  function setFeedback(message) {
    if (feedback) feedback.textContent = message;
  }

  function applyTheme(theme) {
    if (!supportedThemes.has(theme)) return;

    root.dataset.theme = theme;
    buttons.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme));
    });
    themeToggles.forEach(button => {
      const nextTheme = theme === 'dark' ? 'light' : 'dark';
      const label = nextTheme === 'dark' ? 'Oscuro' : 'Claro';
      button.setAttribute('aria-label', `Cambiar a modo ${label.toLowerCase()}`);
      button.setAttribute('title', `Cambiar a modo ${label.toLowerCase()}`);
      button.setAttribute('aria-pressed', String(theme === 'dark'));
      const buttonLabel = button.querySelector('[data-theme-toggle-label]');
      if (buttonLabel) buttonLabel.textContent = label;
    });
    if (themeColor) themeColor.content = theme === 'dark' ? '#071726' : '#f4f1ec';
  }

  function setAdminMode(isAdmin) {
    root.dataset.admin = String(isAdmin);
  }

  window.KJADashboardTheme = { setAdminMode };

  function saveTheme(theme) {
    try {
      window.localStorage.setItem(storageKey, theme);
      setFeedback('');
    } catch (error) {
      setFeedback('No se pudo guardar la preferencia; el tema se restablecerá al recargar.');
      console.error('[dashboard-theme] No se pudo guardar la preferencia.', error);
    }
  }

  let initialTheme = root.dataset.theme === 'dark' ? 'dark' : 'light';
  try {
    const savedTheme = window.localStorage.getItem(storageKey);
    if (supportedThemes.has(savedTheme)) initialTheme = savedTheme;
  } catch (error) {
    setFeedback('No se pudo leer la preferencia guardada; el tema no persistirá al recargar.');
    console.error('[dashboard-theme] No se pudo leer la preferencia guardada.', error);
  }
  applyTheme(initialTheme);

  buttons.forEach(button => {
    button.addEventListener('click', () => {
      const theme = button.dataset.themeChoice;
      if (!supportedThemes.has(theme)) return;

      applyTheme(theme);
      saveTheme(theme);
    });
  });

  themeToggles.forEach(button => {
    button.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      saveTheme(nextTheme);
    });
  });
})();

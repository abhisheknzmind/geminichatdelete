(async () => {
  'use strict';

  const { load, save, t } = globalThis.GQD;
  const form = document.getElementById('settings');
  const status = document.getElementById('status');
  let statusTimer;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }

  /** Greys out options that only matter when another option is on. */
  function refreshDependencies() {
    for (const row of form.querySelectorAll('[data-depends]')) {
      const on = form.elements[row.dataset.depends].checked;
      row.classList.toggle('disabled', !on);
      row.querySelector('input').disabled = !on;
    }
  }

  const settings = await load();
  for (const input of form.querySelectorAll('input[type="checkbox"]')) {
    input.checked = !!settings[input.name];
  }
  refreshDependencies();

  form.addEventListener('change', async (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement)) return;
    refreshDependencies();
    try {
      await save({ [input.name]: input.checked });
      status.textContent = t('optSaved');
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => (status.textContent = ''), 1500);
    } catch (err) {
      status.textContent = String(err?.message || err);
    }
  });
})();

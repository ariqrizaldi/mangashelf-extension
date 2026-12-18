// Set the saved palette before either extension page paints.
(() => {
  const root = document.documentElement;
  const sun =
    '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>';
  const moon = '<path d="M20.5 14a9 9 0 0 1-10.5-11A9.2 9.2 0 1 0 20.5 14Z"/>';
  function apply() {
    const light = localStorage.getItem('theme') === 'light';
    root.dataset.theme = light ? 'light' : 'dark';
    const toggle = document.getElementById('theme');
    if (!toggle) return;
    const en = root.lang === 'en';
    const action = en ? (light ? 'Dark theme' : 'Light theme') : light ? 'Tema gelap' : 'Tema terang';
    toggle.title = (en ? 'Use ' : 'Gunakan ') + action.toLowerCase();
    toggle.setAttribute('aria-label', toggle.title);
    toggle.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">${light ? moon : sun}</svg><span>${action}</span>`;
  }
  apply();
  window.addEventListener('shelf-language', apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').addEventListener('click', () => {
      localStorage.setItem('theme', root.dataset.theme === 'light' ? 'dark' : 'light');
      apply();
    });
  });
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme' || event.key === null) apply();
  });
})();

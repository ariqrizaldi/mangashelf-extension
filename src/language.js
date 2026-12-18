import { setLanguage, tr } from './i18n.js';

// Only capture static labels in the extension shell, before any user content is rendered.
export async function initLanguage(refresh) {
  const selector = document.getElementById('language');
  const labels = [...document.querySelectorAll('[data-en]')].map((el) => [el, el.textContent]);
  const aria = [...document.querySelectorAll('[data-aria-en]')].map((el) => [
    el,
    el.getAttribute('aria-label'),
  ]);
  const search = document.getElementById('search');
  const placeholder = search.placeholder;
  const popup = document.body.classList.contains('popup');
  const dialog = document.getElementById('dialog');
  let pending;
  function apply(value, rerender = true) {
    if (dialog?.open) {
      pending = value;
      return;
    }
    setLanguage(value);
    document.documentElement.lang = selector.value = tr('id', 'en');
    for (const [el, id] of labels) el.textContent = tr(id, el.dataset.en);
    for (const [el, id] of aria) el.setAttribute('aria-label', tr(id, el.dataset.ariaEn));
    search.placeholder = tr(placeholder, search.dataset.placeholderEn);
    selector.title = selector.getAttribute('aria-label');
    if (popup) document.title = tr('MangaShelf · Cek cepat', 'MangaShelf · Quick check');
    if (!rerender)
      document.getElementById(popup ? 'results' : 'main').textContent = tr(
        'Membuka koleksi…',
        'Opening collection…',
      );
    window.dispatchEvent(new Event('shelf-language'));
    if (rerender) refresh();
  }
  dialog?.addEventListener('close', () => {
    if (pending !== undefined) {
      apply(pending);
      pending = undefined;
    }
  });
  const { language = 'id' } = await chrome.storage.local.get('language');
  apply(language, false);
  selector.addEventListener('change', () => chrome.storage.local.set({ language: selector.value }));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.language) apply(changes.language.newValue || 'id');
  });
}

const id = location.pathname.match(/^\/manga\/(\d+)(?:\/|$)/)?.[1];
const heading = document.querySelector('h1');
if (id && heading) {
  const button = document.createElement('button');
  function label(language) {
    button.lang = language === 'en' ? 'en' : 'id';
    button.textContent = language === 'en' ? '＋ Add to MangaShelf' : '＋ Tambah ke MangaShelf';
  }
  chrome.storage.local.get('language').then(({ language }) => label(language));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.language) label(changes.language.newValue);
  });
  button.style.cssText =
    'background:#c61d26;color:white;border:2px solid #17181b;cursor:pointer;font:bold 14px sans-serif;padding:8px;margin:6px 0';
  button.addEventListener('click', (event) => {
    if (event.isTrusted)
      chrome.runtime.sendMessage({ id, title: heading.textContent.trim().slice(0, 200) });
  });
  heading.after(button);
}

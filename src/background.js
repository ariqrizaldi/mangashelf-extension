import { installCatalog } from './db.js';

async function updateTitle() {
  const { language } = await chrome.storage.local.get('language');
  await chrome.action.setTitle({
    title: language === 'en' ? 'MangaShelf · Check volumes' : 'MangaShelf · Cek volume',
  });
}
chrome.runtime.onStartup.addListener(updateTitle);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.language) updateTitle();
});

chrome.runtime.onInstalled.addListener(() => {
  updateTitle();
  installCatalog().catch(console.error);
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith('https://myanimelist.net/manga/'))
    return;
  if (!/^\d{1,10}$/.test(message.id)) return;
  const params = new URLSearchParams({ id: message.id, title: message.title });
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html#mal?' + params) });
});

import { tr, locale, bookCount } from './i18n.js';
import { parse, normalize, searchKey, stats, compact } from './model.js';
export const $ = (id) => document.getElementById(id);
export const esc = (text) =>
  String(text ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export const num = (n) => n.toLocaleString(locale());
export function cover(b) {
  const initials = b.judul
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join('')
    .toUpperCase();
  // Only saved collection records have a local ID. Catalog entries have just mal_id.
  const url = b.id ? b.cover_url : '';
  return `<span class="cover"><span>${esc(initials)}</span>${/^https:\/\//i.test(url) ? `<img src="${esc(url)}" alt="${esc(b.judul)}" referrerpolicy="no-referrer" loading="lazy">` : ''}</span>`;
}
document.addEventListener(
  'error',
  (event) => {
    if (event.target instanceof HTMLImageElement && event.target.closest('.cover')) event.target.remove();
  },
  true,
);
export function options(values, current) {
  return Object.entries(values)
    .map(
      ([key, label]) =>
        `<option value="${esc(key)}" ${String(current) === key ? 'selected' : ''}>${esc(label)}</option>`,
    )
    .join('');
}
export const badge = (s) => `<span class="badge ${s.key}">${s.label}</span>`;
export const info = (b, type) =>
  `<span class="name"><strong>${esc(b.judul)}</strong><span class="edition-name">${esc(type.name)}</span><small>${esc(b.author) || tr('Penulis belum diketahui', 'Unknown author')}</small></span>`;
const collectionKeys = new WeakMap();
export const findBooks = (books, query) => {
  const q = normalize(query);
  if (!q) return books.slice();
  const words = q.split(' ');
  return books.filter((b) => {
    // Each edit replaces the book object, so cached terms follow the saved revision.
    if (!collectionKeys.has(b)) collectionKeys.set(b, searchKey(b));
    const key = collectionKeys.get(b);
    return words.every((w) => key.includes(w));
  });
};
export function previewRange(input, target, b, types, editing) {
  try {
    const vols = parse(input.value, b.total);
    const s = stats({ ...b, releases: b.releases.filter((r) => r.id !== editing) }, types);
    const overlap = vols.filter((v) => s.owners.has(v));
    target.textContent =
      bookCount(vols.length, s.type.bundle) +
      (overlap.length ? tr(' · Sudah ada: ', ' · Already owned: ') + compact(overlap) : '');
    target.className = overlap.length ? 'warn' : '';
  } catch (e) {
    target.textContent = input.value ? e.message : '';
    target.className = 'error';
  }
}
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

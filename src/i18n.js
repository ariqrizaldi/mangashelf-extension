// Only translate UI literals. Stable IDs, collection data and backup keys never pass through this helper.
let language = 'id';
export const tr = (id, en) => (language === 'en' ? en : id);
export const locale = () => tr('id-ID', 'en-US');
export function setLanguage(value) {
  language = value === 'en' ? 'en' : 'id';
}
export function quantity(value, id, en, plural = en + 's') {
  return value.toLocaleString(locale()) + ' ' + tr(id, value === 1 ? en : plural);
}
export const bookCount = (n, isVolume = false) =>
  isVolume ? quantity(n, 'volume', 'volume') : quantity(n, 'buku', 'book');
export const archiveCount = (n) => quantity(n, 'arsip', 'entry', 'entries');
export const physicalCount = (n) => quantity(n, 'buku fisik', 'physical book');

export function formatNotice(notice) {
  if (typeof notice === 'string') {
    if (notice.startsWith('Setiap jenis rilisan kini punya kartu sendiri.'))
      return tr(
        notice,
        'Each edition now has its own entry. Existing numbers were kept as book numbers. Check your combined editions. You can download the previous backup under Data & backup.',
      );
    return tr(notice, notice.replace(/, kini kurang (\d+)$/, ', missing $1'));
  }
  return `${notice.title} · ${notice.edition} · total ${notice.before || '?'} → ${notice.after}, ${tr('kini kurang', 'missing')} ${notice.missing}`;
}

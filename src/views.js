import { tr, archiveCount, physicalCount, bookCount, quantity, locale } from './i18n.js';
import {
  compact,
  completion,
  readStates,
  numbers,
  stats,
  defaultType,
  MAX,
  coverage,
  typeLabel,
  titleKey,
} from './model.js';
import { esc, cover, num, badge, info, options } from './ui.js';

export const button = (act, label, id = '', style = '') =>
  `<button type="button" class="${style}" data-act="${act}" data-id="${id}">${label}</button>`;
export const empty = (title, hint, action = '') =>
  `<div class="panel empty"><h2>${title}</h2><p>${hint}</p>${action}</div>`;
const filter = (name, label, values, selected) =>
  `<select aria-label="${label}" id="${name}">${options({ '': label, ...values }, selected)}</select>`;
const stat = (count, label, to) =>
  `<${to ? 'a href="' + to + '"' : 'div'} class="stat panel"><b>${num(count)}</b><span>${label}${to ? ' ↗' : ''}</span></${to ? 'a' : 'div'}>`;
const typesMap = (types) => Object.fromEntries(types.map((t) => [t.id, t.name]));
export function dashboard(views, types, f) {
  const sum = (fn) => views.reduce((total, v) => total + fn(v.s), 0);
  return `<section class="stats">
    ${stat(new Set(views.map(({ b }) => b.mal_id || titleKey(b))).size, tr('Judul unik', 'Unique titles'))}${stat(
      views.length,
      tr('Arsip rilisan', 'Edition entries'),
    )}
    ${stat(
      sum((s) => s.count),
      tr('Buku fisik', 'Physical books'),
      '#jenis',
    )}${stat(
      sum((s) => s.missing.length),
      tr('Nomor kurang', 'Missing numbers'),
      '#kurang',
    )}
    ${stat(
      sum((s) => !['lengkap', 'terbaru'].includes(s.key)),
      tr('Belum lengkap', 'Incomplete'),
    )}
    </section>
    <div class="row spread heading"><h1>${tr('Rak koleksi', 'My shelf')}</h1>
      <div class="row"><span id="resultCount"></span><div class="toggle">
      ${['grid', 'list'].map((mode, i) => `<button data-act="view" data-id="${mode}" aria-label="${i ? tr('Tampilan daftar', 'List view') : tr('Tampilan kisi', 'Grid view')}" aria-pressed="${f.view === mode}"><span class="icon ${mode}"></span></button>`).join('')}</div></div>
    </div>
    <div class="filters">
    ${filter('completion', tr('Semua kelengkapan', 'All progress levels'), completion, f.completion)}
    ${filter('type', tr('Semua jenis rilisan', 'All editions'), typesMap(types), f.type)}
    ${filter('status', tr('Semua status rilis', 'All release statuses'), { ongoing: 'Ongoing', tamat: tr('Tamat', 'Finished') }, f.status)}
    <select id="sort" aria-label="${tr('Urutan', 'Sort order')}">${options({ new: tr('Terakhir ditambah', 'Recently added'), az: tr('Judul A–Z', 'Title A–Z'), lack: tr('Paling banyak kurang', 'Most missing') }, f.sort)}</select>
    </div><div id="shelf"></div>`;
}
function progress(b, s) {
  const size = Math.ceil(s.limit / 64) || 1;
  const segments = numbers(Math.ceil(s.limit / size))
    .map((i) => {
      const start = (i - 1) * size;
      const count = numbers(Math.min(s.limit - start, size)).filter((n) =>
        s.owners.has(start + n),
      ).length;
      return `<i class="${!count ? '' : count === Math.min(size, s.limit - start) ? 'full' : 'partial'}"></i>`;
    })
    .join('');
  return `<div class="meter"><div>${segments}</div><small>${s.owned.length}/${b.total || '?'}</small></div>`;
}
export function shelf(items, f, hasBooks) {
  if (!hasBooks)
    return empty(
      tr('Belum ada manga', 'Your shelf is empty'),
      tr(
        'Cari judul di katalog atau masukkan sendiri untuk mulai mengisi rak.',
        'Search the catalog or enter a title manually to start your collection.',
      ),
      button('add', tr('＋ Tambah manga pertama', '＋ Add your first manga'), '', 'primary'),
    );
  if (!items.length)
    return empty(
      tr('Judul tidak ditemukan', 'No titles found'),
      tr('Coba kata kunci atau filter lain.', 'Try a different keyword or filter.'),
      button('reset', tr('Atur ulang', 'Reset')),
    );
  const pages = Math.ceil(items.length / 24);
  f.page = Math.min(f.page, pages);
  const rows = items.slice((f.page - 1) * 24, f.page * 24);
  const pager =
    pages <= 1
      ? ''
      : `<div class="pager row">
    ${f.page > 1 ? button('page', tr('‹ Kembali', '‹ Back'), f.page - 1) : ''}${tr('Halaman', 'Page')} ${f.page} ${tr('dari', 'of')} ${pages}
    ${f.page < pages ? button('page', tr('Berikutnya ›', 'Next ›'), f.page + 1) : ''}</div>`;
  return `<section class="${f.view === 'grid' ? 'cards' : 'table'}">${rows
    .map(
      ({ b, s }) =>
        `<a class="card" href="#judul/${b.id}">${cover(b)}<div class="cardinfo">${info(b, s.type)}
    <div>${badge(s)}${s.doubles.length ? ` <span class="warn">${tr('Duplikat', 'Duplicate')}</span>` : ''}</div>
    ${progress(b, s)}</div></a>`,
    )
    .join('')}</section>${pager}`;
}
export function detail(b, types) {
  const s = stats(b, types);
  const names = typesMap(types);
  const quick = defaultType(b, types);
  const ongoing = b.status === 'ongoing';
  const unit = quick.bundle ? 'volume' : tr('buku', 'book');
  const conversion =
    quick.size > 1 && b.sourceTotal
      ? quantity(b.sourceTotal, 'volume asli', 'original volume') + ' · ' + typeLabel(quick)
      : typeLabel(quick);
  return `<div class="row heading spread"><a href="#koleksi">${tr('‹ Kembali ke rak', '‹ Back to shelf')}</a><div class="row">${button('edition', tr('＋ Arsip edisi lain', '＋ Add another edition'))}${button('edit', tr('Edit arsip', 'Edit entry'))}${button('delete', tr('Hapus arsip', 'Delete entry'), '', 'danger')}</div></div>
    <div class="detail"><aside class="panel">
    ${cover(b)}<h1>${esc(b.judul)}</h1><strong class="edition-name">${esc(quick.name)}</strong><p class="muted">${esc(b.author) || tr('Penulis belum diketahui', 'Unknown author')}</p>
    ${badge(s)}<p>${readStates[b.reading]}${b.rating ? ' · ★ ' + b.rating + '/5' : ''}</p>
    <dl><dt>${tr('Dimiliki', 'Owned')}</dt><dd>${bookCount(s.owned.length, quick.bundle)}</dd><dt>${tr('Kurang', 'Missing')}</dt><dd>${bookCount(s.missing.length, quick.bundle)}</dd><dt>${tr('Buku fisik', 'Physical books')}</dt><dd>${s.count}</dd></dl>
    ${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
    ${b.mal_id ? `<a target="_blank" rel="noreferrer" href="https://myanimelist.net/manga/${b.mal_id}">MyAnimeList ↗</a>` : ''}
    </aside>
    <div class="stack"><section class="panel stack"><div class="row spread"><h2>${tr('Petak ' + unit, quick.bundle ? 'Volume grid' : 'Book grid')} · ${esc(quick.name)}</h2>
    <div class="toggle">${['ongoing', 'tamat'].map((k, i) => `<button aria-pressed="${b.status === k}" data-act="status" data-id="${k}">${i ? tr('Tamat', 'Finished') : 'Ongoing'}</button>`).join('')}</div></div>
    <div class="row spread"><div>${tr('Total ' + unit + (ongoing ? ' terbit' : ' (final)'), (quick.bundle ? 'Volumes' : 'Books') + (ongoing ? ' released' : ' (final)'))}<small>${conversion}</small></div>
    <div class="stepper">${button('step', '−', '-1')}<input type="number" min="0" max="${MAX}" id="total" value="${b.total}" aria-label="Total ${tr(unit, unit + 's')}">${button('step', '＋', 1)}</div></div>
    <small class="error" id="totalError"></small>
    ${ongoing ? button('step', tr('＋ Terbit nomor ', '＋ New release no. ') + (s.limit + 1), s.limit + 1 - b.total, 'primary') : ''}
    <div class="row legend"><span>${tr('■ Dimiliki', '■ Owned')}</span><span>${tr('□ Belum punya', '□ Not owned')}</span><span class="warn">${tr('× Duplikat', '× Duplicate')}</span></div>
    <div class="tiles">${
      numbers(s.limit)
        .map((n) => {
          const owners = s.owners.get(n) || [];
          const desc = [
            coverage(b, quick, n),
            owners.map((r) => names[r.type] + ' ' + r.label).join(', ') || tr('Belum punya', 'Not owned'),
          ]
            .filter(Boolean)
            .join(' · ');
          return `<button data-act="tile" data-id="${n}" title="${esc(desc)}" aria-label="${unit} ${n}, ${esc(desc)}" class="${owners.length ? 'owned' : ''} ${owners.length > 1 ? 'duplicate' : ''}">${n}</button>`;
        })
        .join('') ||
      `<small>${tr('Isi total atau masukkan rentang untuk membuat petak.', 'Enter a total or a range to create the grid.')}</small>`
    }</div>
    <div class="summary row spread"><strong>${s.summary}</strong>${button('copy', tr('Salin', 'Copy'), b.id)}</div>
    ${s.doubles.length ? `<strong class="warn">${tr('Duplikat pada nomor ', 'Duplicate numbers: ')}${compact(s.doubles)}</strong>` : ''}
    <form id="quick" class="stack">
    <label>${tr('Input cepat · nomor ' + unit, 'Quick entry · ' + unit + ' numbers for')} ${esc(quick.name)}<input id="range" placeholder="1-5, 8, 10" required autocomplete="off"></label>
    <small id="rangePreview" aria-live="polite"></small>
    ${
      quick.bundle
        ? `<div class="row"><button>${tr('Tambah satu buku', 'Add one book')}</button><small>${tr('Masukkan semua nomor dalam satu buku gabungan.', 'Enter all volumes included in one set.')}</small></div>`
        : `<div class="row"><button>${tr('Tambah', 'Add')}</button>${button('remove', tr('Hapus', 'Delete'))}${button('all', tr('Punya semua', 'Own all'))}</div>
    <details><summary>${tr('Lanjutan', 'Advanced')}</summary><p>${tr('Ganti atau kosongkan hanya nomor input cepat. Rilisan lain tetap utuh.', 'Replace or clear only quick entry numbers. Other records stay unchanged.')}</p>
    <div class="row">${button('replace', tr('Ganti semua', 'Replace all'))}${button('clear', tr('Kosongkan', 'Clear'), '', 'danger')}</div></details>`
    }
    </form></section>
    <section class="panel stack" id="releases"><div class="row spread"><h2>${tr('Catatan buku', 'Book records')}</h2>${button('release', tr('＋ Tambah catatan', '＋ Add record'))}</div>
    ${
      b.releases
        .map(
          (
            r,
          ) => `<div class="row spread strip"><div class="grow"><strong>${esc(names[r.type])}${r.quick ? tr(' · Input cepat', ' · Quick entry') : ''}${r.label ? ' · ' + esc(r.label) : ''}</strong>
    <small>No. ${compact(r.vols)} · ${physicalCount(types.find((t) => t.id === r.type).bundle ? 1 : r.vols.length)}</small><div class="note">${esc(r.note)}</div></div>
    <div class="row">${button('release', 'Edit', r.id)}${button('deleteRelease', tr('Hapus', 'Delete'), r.id, 'danger')}</div></div>`,
        )
        .join('') ||
      `<small>${tr('Ketuk petak atau isi nomor buku untuk mulai mencatat.', 'Select a tile or enter book numbers to start tracking.')}</small>`
    }
    </section></div></div>`;
}
export function shopping(views) {
  return `<div class="row spread heading"><h1>${tr('Daftar kurang', 'Missing books')}</h1>${views.length ? `<div class="row">${button('copyAll', tr('Salin semua', 'Copy all'))}${button('txt', tr('Unduh TXT', 'Download TXT'))}${button('shoppingCsv', tr('Unduh CSV', 'Download CSV'))}</div>` : ''}</div>
    <div class="stack">${
      views
        .map(
          ({ b, s }) => `<div class="row panel spread">
    <a class="row grow" href="#judul/${b.id}">${cover(b)}<div class="grow"><strong>${esc(b.judul)} · ${esc(s.type.name)}</strong><small>${s.summary}</small></div></a>
    <div class="row"><span>${bookCount(s.missing.length, s.type.bundle)}</span>${button('copy', tr('Salin', 'Copy'), b.id)}</div></div>`,
        )
        .join('') ||
      empty(
        tr('Daftar kosong', 'Nothing missing'),
        tr('Belum ada volume yang diketahui kurang.', 'There are no known gaps in your collection.'),
        `<a href="#koleksi">${tr('Lihat koleksi ↗', 'View collection ↗')}</a>`,
      )
    }</div>`;
}
export function typeList(views, types) {
  return `<div class="row spread heading"><h1>${tr('Jenis rilisan', 'Editions')}</h1>${button('type', tr('＋ Tambah jenis', '＋ Add type'))}</div>
    <div class="panel"><p>${tr('Setiap jenis punya arsip sendiri untuk judul yang sama. Total buku dihitung dari volume asli dan dibulatkan ke atas. Untuk gabungan manual, masukkan isi setiap set.', 'Each edition of a title has its own entry. Book totals are calculated from the original volume count and rounded up. For manual sets, enter the contents of each set.')}</p>
    ${types
      .map((t) => {
        const count = views.reduce((a, v) => a + (v.s.physical.get(t.id) || 0), 0);
        return `<div class="strip row spread"><div class="grow"><strong>${esc(t.name)}</strong>
      <small>${typeLabel(t)} · ${archiveCount(views.filter((v) => v.s.type.id === t.id).length)} · ${physicalCount(count)}</small></div><div class="row">${button('type', 'Edit', t.id)}${button('deleteType', tr('Hapus', 'Delete'), t.id, 'danger')}</div></div>`;
      })
      .join('')}</div>`;
}
export function settings(state, meta, version) {
  return `<h1 class="heading">Data &amp; backup</h1><div class="stack">
    <section class="panel"><h2>${tr('Cadangkan koleksi', 'Back up your collection')}</h2><p>${tr('Koleksi disimpan di profil Chrome ini. Simpan JSON sebelum mencopot ekstensi atau menghapus profil. CSV cocok untuk spreadsheet.', 'Your collection is stored in this Chrome profile. Save a JSON backup before uninstalling the extension or deleting the profile. Use CSV for spreadsheets.')}</p>
    <div class="row">${button('export', tr('Ekspor JSON', 'Export JSON'))}${button('csv', tr('Ekspor CSV', 'Export CSV'))}<small>${tr('Ekspor JSON terakhir · ', 'Last JSON export · ')}${state.exported ? new Date(state.exported).toLocaleDateString(locale()) : tr('Belum pernah', 'Never')}</small></div></section>
    ${state.legacyBackup ? `<section class="panel"><h2>${tr('Sebelum pemisahan arsip', 'Before the edition update')}</h2><p>${tr('Salinan koleksi sebelum pembaruan ke arsip per edisi.', 'A copy of your collection before editions were split into separate entries.')}</p>` + button('legacy', tr('Unduh JSON lama', 'Download previous JSON')) + '</section>' : ''}
    <section class="panel"><h2>${tr('Impor koleksi', 'Import collection')}</h2><p>${tr('Pilih backup JSON dari ekstensi atau MangaShelf web versi 1. Periksa ringkasannya sebelum menyimpan.', 'Choose a JSON backup from the extension or MangaShelf web version 1. Review the preview before saving.')}</p>
    <input aria-label="${tr('Pilih backup', 'Choose a backup')}" type="file" accept=".json,application/json" id="file"></section>
    <section class="panel"><h2>${tr('Katalog lokal', 'Local catalog')}</h2><p>${tr('Bundel ', 'Bundled on ')}${meta.tanggal} · ${quantity(meta.jumlah, 'judul', 'title')} · ${version === meta.versi ? tr('Terpasang', 'Installed') : tr('Pembaruan tersedia', 'Update available')}</p>
    ${meta.sumber.startsWith('https:') ? `<p>${tr('Metadata MyAnimeList dari ', 'MyAnimeList metadata from ')}<a href="https://www.kaggle.com/datasets/patelris/anime-and-manga-dataset-2026" target="_blank" rel="noreferrer">${tr('patelris, Mei 2026 ↗', 'patelris, May 2026 ↗')}</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>${tr('. Jenis disaring dan kolom disesuaikan.', '. Edition types were filtered and fields adapted.')}</p>` : esc(meta.sumber)}
    <small>${tr('Pencarian berjalan lokal. Hanya judul yang sudah tersimpan di koleksi yang memuat gambar sampul.', 'Search runs locally. Cover images load only for titles saved to your collection.')}</small></section></div>`;
}

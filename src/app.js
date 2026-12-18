import { tr, formatNotice, archiveCount, quantity, bookCount, physicalCount } from './i18n.js';
import { initLanguage } from './language.js';
import {
  load,
  save,
  catalog,
  installCatalog,
  channel,
  currentVersion,
  meta,
  legacyBackup,
} from './db.js';
import {
  MAX,
  uid,
  parse,
  numbers,
  compact,
  normalize,
  check,
  checkNumber,
  readStates,
  stats,
  changeQuick,
  defaultType,
  bookTotal,
  matchBook,
  bookIndex,
  releaseState,
  searchCatalog,
} from './model.js';
import { backup, csv, exportRows, preview, merge } from './backup.js';
import { $, esc, num, options, findBooks, previewRange, download } from './ui.js';
import { button, dashboard, shelf, shopping, detail, typeList, settings } from './views.js';

const main = $('main'),
  dialog = $('dialog'),
  search = $('search'),
  banner = $('banner');
const defaults = () => ({
  page: 1,
  sort: 'new',
  type: '',
  status: '',
  completion: '',
  view: localStorage.view || 'grid',
});
let state,
  views,
  book,
  route,
  version,
  info,
  timer,
  submitHandler,
  filters = defaults(),
  busy = false;
const shoppingList = () =>
  views.filter((v) => v.s.missing.length).sort((x, y) => x.b.judul.localeCompare(y.b.judul));
const line = ({ b, s }) => b.judul + ' · ' + s.type.name + ' — ' + s.summary;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.showPopover();
  clearTimeout(timer);
  timer = setTimeout(() => el.hidePopover(), 3500);
}
function report(error) {
  const target = dialog.open ? $('formError') : null;
  if (target) target.textContent = error.message;
  else toast(error.message);
}
function show(title, content, handler, submit = tr('Simpan', 'Save'), style = 'primary') {
  submitHandler = handler;
  dialog.innerHTML = `<form id="modal" class="stack"><div class="row spread"><h2 id="dialogTitle">${esc(title)}</h2>
    <button type="button" aria-label="${tr('Tutup', 'Close')}" data-act="close">×</button></div>${content}
    <div class="error" role="alert" id="formError"></div>
    ${handler ? `<div class="row end">${button('close', tr('Batal', 'Cancel'))}<button class="${style}">${submit}</button></div>` : ''}</form>`;
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input:not([type="checkbox"])')?.focus();
}
function confirmAction(title, hint, callback, label = tr('Hapus', 'Delete')) {
  show(title, `<p>${esc(hint)}</p>`, callback, label, 'danger');
}
function renderShelf() {
  if (!$('shelf')) return;
  const found = new Set(findBooks(state.books, search.value));
  const f = filters;
  if (f.type && !state.types.some((t) => t.id === f.type)) f.type = '';
  const list = views.filter(
    ({ b, s }) =>
      found.has(b) &&
      (!f.status || b.status === f.status) &&
      (!f.type || s.physical.has(f.type) || b.defaultType === f.type) &&
      (!f.completion || s.key === f.completion),
  );
  list.sort(({ b: a, s: x }, { b, s: y }) =>
    f.sort === 'az'
      ? a.judul.localeCompare(b.judul)
      : f.sort === 'lack'
        ? y.missing.length - x.missing.length
        : b.added - a.added,
  );
  $('resultCount').textContent = archiveCount(list.length);
  $('shelf').innerHTML = shelf(list, f, state.books.length);
}
function render() {
  route = location.hash.slice(1) || 'koleksi';
  views = state.books.map((b) => ({ b, s: stats(b, state.types) }));
  book = state.books.find((b) => route === 'judul/' + b.id);
  const page = ['kurang', 'data', 'jenis'].includes(route) ? route : 'koleksi';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.hash === '#' + page));
  const notices = state.notices.length
    ? `<div class="panel row spread"><div>${state.notices.map((note) => esc(formatNotice(note))).join(`<br>`)}</div>${button('dismiss', tr('Tutup', 'Close'))}</div>`
    : '';
  const reminder =
    state.books.length && Date.now() - (state.exported || state.created) > 30 * 86400000
      ? `<div class="panel row spread">${tr('Sudah lebih dari 30 hari tanpa backup JSON.', 'It has been over 30 days since your last JSON backup.')}${button('export', tr('Ekspor JSON', 'Export JSON'))}</div>`
      : '';
  banner.innerHTML =
    notices +
    reminder +
    (version < info.versi
      ? `<div class="panel row spread">${tr('Katalog baru tersedia.', 'A new catalog is available.')}${button('update', tr('Perbarui master', 'Update catalog'))}</div>`
      : '');
  if (book) main.innerHTML = detail(book, state.types);
  else if (page === 'kurang') main.innerHTML = shopping(shoppingList());
  else if (page === 'jenis') main.innerHTML = typeList(views, state.types);
  else if (page === 'data') main.innerHTML = settings(state, info, version);
  else {
    main.innerHTML = dashboard(views, state.types, filters);
    renderShelf();
  }
  document.title =
    (book?.judul || main.querySelector('h1')?.textContent || tr('Koleksi', 'Collection')) +
    ' · MangaShelf';
}
async function commit(change, destination, message = tr('Tersimpan', 'Saved')) {
  if (busy) return;
  busy = true;
  try {
    const next = structuredClone(state);
    change(
      next,
      next.books.find((b) => b.id === book?.id),
    );
    await save(next);
    state = next;
    dialog.close();
    if (destination && location.hash !== '#' + destination) location.hash = destination;
    else render();
    toast(message);
  } finally {
    busy = false;
  }
}
async function chooseTitle() {
  show(
    tr('Tambah manga', 'Add manga'),
    `<label>${tr('Cari di katalog · ', 'Search catalog · ')}${quantity(info.jumlah, 'judul', 'title')}<input type="search" id="lookup" maxlength="300" placeholder="${tr('Judul, nama Jepang, atau penulis…', 'Title, Japanese title, or author…')}" autocomplete="off" spellcheck="false"></label>
    <div id="matches" class="matches">${tr('Menyiapkan pencarian…', 'Preparing search…')}</div>
    ${button('manual', tr('＋ Tambah manual', '＋ Add manually'))}`,
  );
  const input = $('lookup'),
    target = $('matches');
  const known = bookIndex(state.books);
  const entries = await catalog();
  let sequence = 0;
  async function suggest() {
    const request = ++sequence;
    const found = input.value.trim()
      ? await searchCatalog(entries, input.value)
      : (await Promise.all([13, 11, 126287, 135496].map((id) => entries.byId(id)))).filter(Boolean);
    if (request !== sequence || !target.isConnected || !dialog.open) return;
    target.innerHTML =
      found
        .map((m) => {
          const existing = known.find(m);
          const alt = [m.judul_inggris, m.judul_jepang].find((t) => t && t !== m.judul);
          return `<button type="button" class="match" data-act="pick" data-id="${m.mal_id}">
      <span class="name"><strong>${esc(m.judul)}</strong><small>${esc([alt, m.author].filter(Boolean).join(' · '))}</small>
      <small>${esc(m.tipe)} · ${m.volumes || '?'} vol${m.status_mal ? ' · ' + (releaseState(m) === 'tamat' ? tr('Tamat', 'Finished') : 'Ongoing') : ''}${existing ? tr(' · Pilih edisi lain', ' · Choose another edition') : ''}</small></span></button>`;
        })
        .join('') ||
      (input.value.trim()
        ? tr('Tidak ditemukan. Gunakan Tambah manual.', 'No matches. Choose Add manually.')
        : tr('Ketik untuk mencari judul.', 'Start typing to search for a title.'));
  }
  input.oninput = () => suggest().catch(report);
  await suggest();
}
function pick(m) {
  const existing = matchBook(state.books, m);
  if (existing) {
    dialog.close();
    location.hash = 'judul/' + existing.id;
    return;
  }
  titleForm(m);
}
function typeOptions(selected) {
  return options(Object.fromEntries(state.types.map((t) => [t.id, t.name])), selected);
}
function otherEdition() {
  const { judul, author, mal_id, judul_inggris, judul_jepang, cover_url, status, sourceTotal } = book;
  titleForm({
    judul,
    author,
    mal_id,
    judul_inggris,
    judul_jepang,
    cover_url,
    status,
    volumes: sourceTotal ?? book.total,
  });
}
function titleForm(item = {}, edit = false) {
  const original = item.sourceTotal ?? item.volumes ?? item.total ?? 0;
  const status = item.status || releaseState(item);
  const index = bookIndex(state.books.filter((b) => b.id !== item.id));
  const existing = (t) => item.judul && index.find({ ...item, defaultType: t.id });
  const selected = edit
    ? defaultType(item, state.types)
    : state.types.find((t) => !existing(t)) || state.types[0];
  const total = edit ? item.total : bookTotal(original, selected);
  show(
    edit ? tr('Edit arsip', 'Edit entry') : tr('Tambah manga', 'Add manga'),
    `
    <label>${tr('Judul *', 'Title *')}<input name="judul" value="${esc(item.judul)}" maxlength="300" required></label>
    <label>${tr('Penulis', 'Author')}<input name="author" value="${esc(item.author)}"></label>
    <div class="pair"><label>${tr('Volume asli (0 jika belum tahu)', 'Original volumes (0 if unknown)')}<input name="sourceTotal" type="number" min="0" max="${MAX}" value="${original}" required></label>
    <label>${tr('Status rilis', 'Release status')}<select name="status">${options({ ongoing: 'Ongoing', tamat: tr('Tamat', 'Finished') }, status)}</select></label></div>
    <div class="edition-fields">
      <div class="pair">
        <label>${tr('Jenis rilisan', 'Edition type')}<select name="defaultType">${typeOptions(selected.id)}</select></label>
        <label><span id="totalLabel">${tr('Total buku edisi ini', 'Books in this edition')}</span><input name="total" type="number" min="0" max="${MAX}" value="${total}" required></label>
      </div>
      <small id="conversion" aria-live="polite"></small>
      <div id="existingArchive"></div>
    </div>
    ${edit ? '' : `<div><label><span id="ownedLabel">${tr('Nomor buku dimiliki (opsional)', 'Book numbers owned (optional)')}</span><input name="initialRange" placeholder="1-5, 8, 10" autocomplete="off"></label><small id="initialHint" aria-live="polite"></small></div>`}
    <div class="pair"><label>${tr('Status baca *', 'Reading status *')}<select name="reading">${options(readStates, item.reading)}</select></label>
    <label>Rating<select name="rating">${options([tr('Tanpa rating', 'Not rated'), '1 ★', '2 ★', '3 ★', '4 ★', '5 ★'], item.rating)}</select></label></div>
    <label>${tr('URL sampul (HTTPS)', 'Cover URL (HTTPS)')}<input name="cover_url" type="url" pattern="https://.+" value="${esc(item.cover_url)}" placeholder="https://…"></label>
    <label>${tr('Catatan', 'Notes')}<textarea name="note" rows="2">${esc(item.note)}</textarea></label>`,
    ({ initialRange, ...data }) => {
      const judul = data.judul.trim();
      check(judul, tr('Judul wajib diisi.', 'Enter a title.'));
      const id = edit ? item.id : uid();
      const type = state.types.find((t) => t.id === data.defaultType);
      const value = +data.total;
      const sourceTotal = +data.sourceTotal;
      if (edit && value !== total)
        check(
          value >= stats(item, state.types).high,
          tr(
            'Total di bawah nomor buku yang sudah dimiliki.',
            'The total is below a book number you own.',
          ),
        );
      if (edit && item.releases.length && type.id !== selected.id) {
        check(
          type.bundle === selected.bundle,
          tr(
            'Untuk mengganti cara pencatatan gabungan manual, buat arsip baru.',
            'Create a new entry to switch to or from a manual set.',
          ),
        );
      }
      const next = {
        ...data,
        judul,
        id,
        sourceTotal,
        total: value,
        rating: +data.rating,
        mal_id: item.mal_id || null,
        judul_inggris: item.judul_inggris || '',
        judul_jepang: item.judul_jepang || '',
        releases: (item.releases || []).map((r) => ({ ...r, type: type.id })),
        manual:
          !item.mal_id ||
          sourceTotal !== original ||
          value !== bookTotal(sourceTotal, type) ||
          (edit && item.manual && selected.id === type.id && total === value),
        added: item.added ?? Date.now(),
      };
      check(
        !index.find(next),
        tr(
          'Arsip judul dan jenis ini sudah ada. Pilih jenis lain.',
          'This title and edition already exist. Choose another edition.',
        ),
      );
      if (!edit && initialRange?.trim()) changeQuick(next, state.types, parse(initialRange, value));
      return commit((s) => {
        s.books = s.books.filter((b) => b.id !== id);
        s.books.push(next);
      }, 'judul/' + id);
    },
  );
  const fields = $('modal').elements;
  function updateHint(event) {
    const type = state.types.find((t) => t.id === fields.defaultType.value);
    const source = +fields.sourceTotal.value;
    const computed = bookTotal(source, type);
    if (['sourceTotal', 'defaultType'].includes(event?.target.name)) {
      fields.total.value = edit && type.id === selected.id && source === original ? total : computed;
    }
    const current = +fields.total.value;
    $('totalLabel').textContent = type.bundle
      ? tr('Total volume', 'Total volumes')
      : tr('Total buku edisi ini', 'Books in this edition');
    const conversion = type.bundle
      ? tr('Catat volume di dalam satu set.', 'Enter the volumes included in one set.')
      : source
        ? quantity(source, 'volume asli', 'original volume') +
          ' → ' +
          bookCount(computed) +
          (computed !== current ? tr(' · Total disesuaikan manual', ' · Manual total') : '')
        : tr(
            'Isi volume asli untuk menghitung total buku otomatis.',
            'Enter the original volume count to calculate the number of books.',
          );
    $('conversion').textContent =
      conversion +
      (edit && selected.id !== type.id
        ? tr(' · Nomor lama tetap sama.', ' · Existing numbers will stay the same.')
        : '');
    const other = index.find({ ...item, judul: fields.judul.value, defaultType: type.id });
    $('existingArchive').innerHTML = other
      ? `<a href="#judul/${other.id}">${tr('Arsip ini sudah ada. Buka arsip ↗', 'Already in your collection. Open entry ↗')}</a>`
      : '';
    $('modal').querySelector('button.primary').disabled = !!other;
    if (edit) return;
    $('ownedLabel').textContent = type.bundle
      ? tr('Volume dalam satu set (opsional)', 'Volumes in one set (optional)')
      : tr('Nomor buku dimiliki (opsional)', 'Book numbers owned (optional)');
    const range = fields.initialRange.value.trim();
    const hint = $('initialHint');
    hint.className = '';
    if (!range) {
      hint.textContent = '';
      return;
    }
    try {
      const vols = parse(range, current);
      hint.textContent = type.bundle
        ? bookCount(vols.length, true) + ' · 1 set'
        : physicalCount(vols.length);
    } catch (e) {
      hint.className = 'error';
      hint.textContent = e.message;
    }
  }
  $('modal').addEventListener('input', updateHint);
  $('existingArchive').addEventListener('click', (event) => {
    if (event.target.closest('a')) dialog.close();
  });
  updateHint();
}
function typeForm(id) {
  const t = state.types.find((t) => t.id === id);
  const used = t && bookUses(id);
  show(
    t ? tr('Edit jenis', 'Edit type') : tr('Tambah jenis', 'Add type'),
    `<label>${tr('Nama jenis', 'Edition name')}<input required name="name" maxlength="64" value="${esc(t?.name)}"></label>
    <label>${tr('Volume asli per buku', 'Original volumes per book')}<input name="size" type="number" min="1" max="${MAX}" required value="${t?.size || 1}" ${used || t?.bundle ? 'disabled' : ''}></label>
    <label class="check"><input name="bundle" type="checkbox" ${t?.bundle ? 'checked' : ''} ${used ? 'disabled' : ''}>${tr(' Gabungan manual · catat isi tiap set', ' Manual set · record the contents of each set')}</label>
    ${used ? `<small>${tr('Jenis yang sudah digunakan hanya dapat diganti namanya.', 'You can only rename an edition type already in use.')}</small>` : ''}`,
    (data) => {
      const name = data.name.trim();
      check(
        name && !state.types.some((x) => x.id !== id && normalize(name) === normalize(x.name)),
        tr('Isi nama jenis yang belum digunakan.', 'Enter a unique edition name.'),
      );
      return commit((s) => {
        const bundle = used ? t.bundle : !!data.bundle;
        const type = {
          id: id || uid(),
          name,
          bundle,
          size: used ? t.size : bundle ? undefined : +data.size,
        };
        if (t) s.types[s.types.findIndex((t) => t.id === id)] = type;
        else s.types.push(type);
        check(
          s.types.some((t) => !t.bundle),
          tr(
            'Sisakan satu jenis satuan untuk input cepat.',
            'Keep a numbered edition type for quick entry.',
          ),
        );
      });
    },
  );
  const fields = $('modal').elements;
  fields.bundle.onchange = () => {
    fields.size.disabled = fields.bundle.checked;
  };
}
const bookUses = (id) =>
  state.books.some((b) => b.defaultType === id || b.releases.some((r) => r.type === id));
function releaseForm(id, preset = '') {
  const r = book.releases.find((r) => r.id === id);
  show(
    r ? tr('Edit catatan buku', 'Edit book record') : tr('Tambah catatan buku', 'Add book record'),
    `<strong>${esc(defaultType(book, state.types).name)}</strong>
    <label>${defaultType(book, state.types).bundle ? tr('Volume dalam satu set', 'Volumes in one set') : tr('Nomor buku', 'Book number')} *<input required name="range" id="releaseRange" value="${r ? compact(r.vols) : preset}" placeholder="1-3, 5"></label>
    <small id="live" role="status"></small>
    <label>Label<input name="label" placeholder="${tr('Misalnya 3-in-1 edisi 7', 'For example, 3-in-1 book 7')}" value="${esc(r?.label)}"></label>
    <label>${tr('Catatan', 'Notes')}<textarea name="note">${esc(r?.note)}</textarea></label>`,
    (data) => {
      const vols = parse(data.range, book.total);
      const quick = !!r?.quick && !data.label && !data.note;
      const release = {
        id: id || uid(),
        vols,
        type: book.defaultType,
        label: data.label,
        note: data.note,
        quick,
      };
      return commit((_, b) => {
        b.releases = b.releases.filter((x) => x.id !== id);
        b.releases.push(release);
      });
    },
  );
  const input = $('releaseRange');
  input.oninput = () => previewRange(input, $('live'), book, state.types, id);
  input.oninput();
}
function setTotal(value) {
  try {
    checkNumber(value, 0);
    check(
      value >= stats(book, state.types).high,
      tr(
        'Total tidak boleh di bawah nomor tertinggi yang sudah dimiliki.',
        'The total cannot be lower than the highest number you own.',
      ),
    );
    if (value === book.total) return;
    return commit((_, b) => {
      b.total = value;
      b.manual = true;
    });
  } catch (e) {
    $('total').value = book.total;
    $('totalError').textContent = e.message;
  }
}
function quick(mode, values) {
  try {
    const vols = values || parse($('range').value, book.total);
    const run = () => commit((s, b) => changeQuick(b, s.types, vols, mode));
    if (mode === 'replace')
      return confirmAction(
        tr('Ganti input cepat?', 'Replace quick entry?'),
        tr(
          'Nomor input cepat sebelumnya akan diganti. Rilisan lain tetap utuh.',
          'This will replace the numbers in the quick entry. Other records will stay unchanged.',
        ),
        run,
        tr('Ganti', 'Replace'),
      );
    return run().catch((e) => {
      $('rangePreview').className = 'error';
      $('rangePreview').textContent = e.message;
    });
  } catch (e) {
    $('rangePreview').className = 'error';
    $('rangePreview').textContent = e.message;
  }
}
function tile(n) {
  const owners = stats(book, state.types).owners.get(n) || [];
  if (!owners.length && defaultType(book, state.types).bundle) return releaseForm('', String(n));
  if (!owners.length) return quick('add', [n]);
  if (owners.length === 1 && owners[0].quick) return quick('remove', [n]);
  show(
    tr('Nomor ', 'Number ') + n,
    `<p>${tr('Edit rilisan untuk mengubah nomor yang tercakup.', 'Edit a record to change the numbers it covers.')}</p>` +
      owners
        .map((r) =>
          button(
            'release',
            'Edit ' + esc(state.types.find((t) => t.id === r.type).name) + ' · ' + compact(r.vols),
            r.id,
          ),
        )
        .join(''),
  );
}
async function importFile(file) {
  if (!file) return;
  const data = JSON.parse(await file.text());
  const source = preview(data, data.versi === 1 ? await (await catalog()).forMigration() : []);
  const known = bookIndex(state.books);
  const skip = source.books.filter((b) => {
    const name = source.types.find((t) => t.id === b.defaultType)?.name;
    const type = state.types.find((t) => normalize(t.name) === normalize(name));
    return type && known.find({ ...b, defaultType: type.id });
  }).length;
  show(
    tr('Pratinjau impor', 'Import preview'),
    `<p>${esc(data.aplikasi)} · ${archiveCount(source.books.length)} · ${quantity(source.copies, 'catatan', 'record')} · ${quantity(source.types.length, 'jenis', 'edition type')}</p>
    ${source.web ? `<small>${quantity(source.books.filter((b) => b.mal_id).length, 'judul', 'title')} ${tr('cocok dengan katalog. Volume akan dimasukkan sebagai Tankobon.', 'matched in the catalog. Volumes will be imported as Tankobon.')}</small>` : ''}
    <div class="preview">${source.books
      .slice(0, 10)
      .map((b) => esc(b.judul) + ' · ' + esc(source.types.find((t) => t.id === b.defaultType)?.name))
      .join(`<br>`)}${source.books.length > 10 ? '<br>…' : ''}</div>
    <label>${tr('Cara impor', 'Import mode')}<select name="mode"><option value="merge">${tr(`Gabungkan · lewati ${skip} arsip yang sudah ada`, `Merge · skip ${skip} existing ${skip === 1 ? 'entry' : 'entries'}`)}</option><option value="replace">${tr('Ganti seluruh koleksi dan jenis rilisan', 'Replace the entire collection and all edition types')}</option></select></label>`,
    (form) => {
      const replace = form.mode === 'replace';
      const run = () =>
        commit((s) => merge(s, source, replace), 'koleksi', tr('Impor selesai', 'Import complete'));
      if (replace)
        return confirmAction(
          tr('Ganti seluruh koleksi?', 'Replace your entire collection?'),
          tr(
            `${state.books.length} arsip beserta jenis rilisan saat ini akan diganti dengan data berkas.`,
            `The file will replace your current collection (${archiveCount(state.books.length)}) and all edition types.`,
          ),
          run,
          tr('Ganti koleksi', 'Replace collection'),
        );
      return run();
    },
    tr('Impor', 'Import'),
  );
}
async function copy(text) {
  await navigator.clipboard.writeText(text);
  toast(tr('Disalin', 'Copied'));
}
const actions = {
  close: () => dialog.close(),
  add: chooseTitle,
  manual: () => titleForm({ judul: $('lookup').value }),
  pick: async (id) => titleForm(await (await catalog()).byId(+id)),
  edition: otherEdition,
  view: (id) => {
    localStorage.view = filters.view = id;
    render();
  },
  page: (id) => {
    filters.page = +id;
    renderShelf();
    scrollTo(0, 0);
  },
  reset: () => {
    filters = defaults();
    search.value = '';
    render();
  },
  edit: () => titleForm(book, true),
  delete: () =>
    confirmAction(
      tr('Hapus ', 'Delete ') + book.judul + '?',
      tr('Hanya arsip ', 'Only the ') +
        defaultType(book, state.types).name +
        tr(' yang akan dihapus.', ' entry will be deleted.'),
      () =>
        commit(
          (s, b) => {
            s.books = s.books.filter((x) => x.id !== b.id);
          },
          'koleksi',
          tr('Arsip dihapus', 'Entry deleted'),
        ),
    ),
  type: typeForm,
  deleteType: (id) => {
    check(
      !bookUses(id),
      tr(
        'Jenis masih digunakan. Pindahkan rilisannya dulu.',
        'This edition type is in use. Move its entries first.',
      ),
    );
    check(
      state.types.some((t) => t.id !== id && !t.bundle),
      tr('Sisakan satu jenis satuan untuk input cepat.', 'Keep a numbered edition type for quick entry.'),
    );
    confirmAction(
      tr('Hapus jenis?', 'Delete edition type?'),
      tr('Jenis ini akan dihapus dari daftar.', 'This type will be removed from the list.'),
      () =>
        commit((s) => {
          s.types = s.types.filter((t) => t.id !== id);
        }),
    );
  },
  release: releaseForm,
  deleteRelease: (id) =>
    confirmAction(
      tr('Hapus catatan buku?', 'Delete book record?'),
      tr(
        'Nomor yang hanya ada di catatan ini akan hilang dari arsip.',
        'Numbers listed only in this record will be removed from the entry.',
      ),
      () =>
        commit((_, b) => {
          b.releases = b.releases.filter((r) => r.id !== id);
        }),
    ),
  step: (id) => setTotal(book.total + Number(id)),
  status: (id) =>
    commit((_, b) => {
      b.status = id;
    }),
  tile: (id) => tile(+id),
  remove: () => quick('remove'),
  replace: () => quick('replace'),
  clear: () => quick('replace', []),
  all: () => {
    const s = stats(book, state.types);
    check(s.limit, tr('Isi total volume dulu.', 'Enter the total first.'));
    return quick('add', numbers(s.limit));
  },
  copy: (id) => copy(line(views.find((v) => v.b.id === id))),
  copyAll: () => copy(shoppingList().map(line).join('\n')),
  txt: () =>
    download(
      tr('daftar-kurang.txt', 'missing-books.txt'),
      shoppingList().map(line).join('\r\n'),
      'text/plain',
    ),
  shoppingCsv: () =>
    download(
      tr('daftar-kurang.csv', 'missing-books.csv'),
      csv([
        [tr('Judul', 'Title'), tr('Jenis rilisan', 'Editions'), tr('Nomor kurang', 'Missing numbers')],
        ...shoppingList().map(({ b, s }) => [b.judul, s.type.name, compact(s.missing)]),
      ]),
      'text/csv',
    ),
  csv: () => download('mangashelf.csv', csv(exportRows(views, state.types)), 'text/csv'),
  legacy: async () =>
    download(
      tr('mangashelf-sebelum-migrasi.json', 'mangashelf-before-migration.json'),
      backup(await legacyBackup()),
      'application/json',
    ),
  export: () => {
    download(
      'mangashelf-' + new Date().toISOString().slice(0, 10) + '.json',
      backup(state),
      'application/json',
    );
    return commit(
      (s) => {
        s.exported = Date.now();
      },
      null,
      tr('Unduhan JSON dimulai', 'JSON download started'),
    );
  },
  dismiss: () =>
    commit((s) => {
      s.notices = [];
    }),
  update: () => start(true),
};
document.addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-act]');
  if (!btn || !state || busy) return;
  try {
    await actions[btn.dataset.act](btn.dataset.id);
  } catch (e) {
    report(e);
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    if (e.target.id === 'modal') await submitHandler?.(Object.fromEntries(new FormData(e.target)));
    else if (e.target.id === 'quick') await quick('add');
  } catch (err) {
    report(err);
  }
});
document.addEventListener('input', (e) => {
  if (e.target === search && state) {
    filters.page = 1;
    if (!$('shelf')) location.hash = 'koleksi';
    else renderShelf();
  }
  if (e.target.id === 'range') previewRange(e.target, $('rangePreview'), book, state.types);
});
document.addEventListener('change', async (e) => {
  const { id, value } = e.target;
  try {
    if (['sort', 'type', 'completion', 'status'].includes(id)) {
      filters[id] = value;
      filters.page = 1;
      renderShelf();
    }
    if (id === 'total') await setTotal(e.target.valueAsNumber);
    if (id === 'file') {
      const file = e.target.files[0];
      e.target.value = '';
      await importFile(file);
    }
  } catch (err) {
    report(
      err instanceof SyntaxError ? Error(tr('Berkas JSON tidak valid.', 'Invalid JSON file.')) : err,
    );
  }
});
async function navigate() {
  dialog.close();
  if (!state) return;
  render();
  scrollTo(0, 0);
  if (route === 'tambah' || route.startsWith('mal?')) {
    history.replaceState(null, '', '#koleksi');
    if (route === 'tambah') return chooseTitle();
    const params = new URLSearchParams(route.split('?')[1]);
    const mal_id = Number(params.get('id'));
    if (Number.isSafeInteger(mal_id) && mal_id > 0)
      pick(
        (await (await catalog()).byId(mal_id)) || {
          mal_id,
          judul: params.get('title') || '',
          manual: true,
        },
      );
  }
}
window.addEventListener('hashchange', () => navigate().catch(report));
function progress(offset, total) {
  banner.innerHTML = `<div class="panel row">${tr('Memuat katalog · ', 'Loading catalog · ')}${num(offset)} / ${num(total)} <progress value="${offset}" max="${total}"></progress></div>`;
}
channel.onmessage = async ({ data }) => {
  if (data.offset) return progress(data.offset, data.total);
  if (!state || busy) return;
  if (dialog.open) {
    toast(
      tr(
        'Koleksi berubah. Tutup formulir untuk memuat ulang.',
        'Collection updated. Close the form to refresh.',
      ),
    );
    dialog.addEventListener('close', () => start(), { once: true });
    return;
  }
  state = await load();
  version = await currentVersion();
  render();
};
async function start(upgrade = false) {
  try {
    info = await meta;
    await installCatalog(progress, upgrade);
    version = await currentVersion();
    state = await load();
    await navigate();
  } catch (e) {
    banner.innerHTML = '';
    main.innerHTML = `<p class="error">${esc(e.message)}</p><a href="index.html">${tr('Coba lagi', 'Retry')}</a>`;
  }
}
await initLanguage(() => {
  if (!state) return;
  const range = $('range')?.value;
  const expanded = $('quick')?.querySelector('details')?.open;
  render();
  if (expanded) $('quick').querySelector('details').open = true;
  if (range && $('range')) {
    $('range').value = range;
    previewRange($('range'), $('rangePreview'), book, state.types);
  }
});
start();

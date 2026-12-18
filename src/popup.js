import { tr, archiveCount } from './i18n.js';
import { initLanguage } from './language.js';
import { load, save, channel, installCatalog } from './db.js';
import {
  changeQuick,
  stats,
  checkNumber,
  check,
  defaultType,
  parse,
  MAX,
  coverage,
  editionGroups,
  originalVolume,
  parseVolumeSearch,
  compact,
} from './model.js';
import { $, cover, info, findBooks, badge, esc } from './ui.js';

const results = $('results'),
  search = $('search');
let state,
  selected,
  groups,
  indexedBooks,
  sourceMode = false,
  busy = false;

function volumeResult(editions, n) {
  if (!Number.isInteger(n) || n < 1 || n > MAX)
    return tr('Isi nomor volume dari 1 sampai ', 'Enter a volume number from 1 to ') + MAX + '.';
  const hits = originalVolume(editions, state.types, n);
  if (!hits.length) {
    const outOfRange = editions.every((b) => b.sourceTotal && n > b.sourceTotal);
    return outOfRange
      ? 'Volume ' +
          n +
          tr(' melebihi total volume asli yang tercatat.', ' exceeds the recorded original volume count.')
      : tr('Belum punya volume ', 'You do not own volume ') +
          n +
          tr(' di edisi mana pun.', ' in any edition.');
  }
  const rows = hits.map(({ book, type, number, owners }) => {
    const name = esc(type.name);
    if (type.bundle) {
      return owners
        .map(
          (r) => `<span>${name}${r.label ? ' · ' + esc(r.label) : ''} · vol. ${compact(r.vols)}</span>`,
        )
        .join('');
    }
    const range = coverage(book, type, number);
    const copies = owners.length > 1 ? ' · ' + owners.length + tr(' salinan', ' copies') : '';
    return `<span>${name} · ${tr('buku', 'book')} ${number}${copies}${range ? `<small>` + range + '</small>' : ''}</span>`;
  });
  return `<span class="volume-result"><b>${tr('Sudah punya volume ', 'You own volume ')}${n}</b>${rows.join('')}</span>`;
}

function render() {
  if (!state) return;
  if (indexedBooks !== state.books) {
    groups = editionGroups(state.books);
    indexedBooks = state.books;
  }
  const book = state.books.find((b) => b.id === selected);
  if (!book) {
    const query = parseVolumeSearch(search.value);
    const items = findBooks(state.books, query?.title ?? search.value).sort((a, b) => b.added - a.added);
    if (query && items.length) {
      const titles = new Map();
      for (const item of items) {
        const editions = groups.get(item.id);
        if (!titles.has(editions)) titles.set(editions, item);
        if (titles.size >= 30) break;
      }
      results.innerHTML = `<small>${tr('Volume asli · Semua edisi', 'Original volume · All editions')}</small><div class="matches">${[
        ...titles,
      ]
        .map(
          ([editions, b]) =>
            `<button class="match" data-book="${b.id}" data-source="${query.volume}">${cover(b)}
          <span class="name"><strong>${esc(b.judul)}</strong>${volumeResult(editions, query.volume)}</span><span>›</span></button>`,
        )
        .join('')}</div>`;
      return;
    }
    results.innerHTML = items.length
      ? `<small>${search.value ? tr('Hasil pencarian', 'Search results') : tr('Terakhir ditambah', 'Recently added')}</small>
      <div class="matches">${items
        .slice(0, 30)
        .map(
          (b) =>
            `<button class="match" data-book="${b.id}">${cover(b)}${info(b, defaultType(b, state.types))}<span>›</span></button>`,
        )
        .join('')}</div>`
      : `<div class="empty"><h2>${state.books.length ? tr('Judul tidak ditemukan', 'No titles found') : tr('Rak masih kosong', 'Your shelf is empty')}</h2><p>${state.books.length ? tr('Coba judul atau penulis lain.', 'Try another title or author.') : tr('Tambahkan manga untuk mengecek volume di sini.', 'Add manga to check volumes here.')}</p></div>`;
    return;
  }
  const s = stats(book, state.types);
  const type = defaultType(book, state.types);
  const editions = groups.get(book.id);
  const archiveUnit = type.bundle ? tr('Isi set', 'Set contents') : tr('Nomor buku', 'Book number');
  results.innerHTML = `<div class="stack">
    <div class="row spread"><button id="back">${tr('‹ Kembali', '‹ Back')}</button><span id="checkStatus"></span></div>
    <a class="row" href="index.html#judul/${book.id}" target="_blank">${cover(book)}<span id="checkTitle" class="grow"></span> ↗</a>
    <div class="toggle" role="group" aria-label="${tr('Cara cek', 'Lookup mode')}">
      <button id="bookMode">${archiveUnit}</button><button id="sourceMode">${tr('Volume asli', 'Original volume')}</button>
    </div>
    <div class="summary" id="archiveSummary">${s.summary}</div>
    <label><span id="inputLabel"></span><input type="number" min="1" max="${MAX}" placeholder="${tr('Misalnya 25', 'For example, 25')}" id="volume"></label>
    <strong id="answer" aria-live="polite"></strong>
    ${type.bundle ? `<label id="bundleLabel" hidden>${tr('Volume dalam satu buku', 'Volumes in one book')}<input id="bundleRange" placeholder="${tr('Misalnya 1-3', 'For example, 1-3')}"></label>` : ''}
    <button id="quickAdd" class="primary" hidden></button></div>`;
  const input = $('volume'),
    answer = $('answer'),
    btn = $('quickAdd');
  $('back').onclick = () => {
    selected = null;
    render();
    search.focus();
  };
  input.oninput = () => {
    btn.hidden = true;
    if (type.bundle) $('bundleLabel').hidden = true;
    answer.textContent = '';
    if (!input.value) return;
    try {
      const n = input.valueAsNumber;
      checkNumber(n);
      if (sourceMode) {
        answer.innerHTML = volumeResult(editions, n);
        return;
      }
      const owners = s.owners.get(n) || [];
      if (owners.length) {
        const names = owners.map((r) =>
          [state.types.find((t) => t.id === r.type).name, r.label].filter(Boolean).join(' · '),
        );
        answer.textContent =
          (owners.length > 1 ? tr('Duplikat', 'Duplicate') : tr('Sudah punya', 'Owned')) +
          ' (' +
          names.join(', ') +
          ')';
      } else {
        check(
          !book.total || n <= book.total,
          tr(
            'Belum punya. Naikkan total di rak dulu.',
            'Not owned. Increase the total on your shelf first.',
          ),
        );
        answer.textContent = tr('Belum punya', 'Not owned');
        if (type.bundle) {
          $('bundleLabel').hidden = false;
          $('bundleRange').value = n;
        }
        btn.textContent =
          tr('＋ Tambah ', '＋ Add ') +
          (type.bundle ? tr('satu buku', 'one book') : tr('buku ', 'book ') + n) +
          ' · ' +
          type.name;
        btn.hidden = false;
      }
      const contents = coverage(book, type, n);
      if (contents) answer.textContent += ' · ' + contents;
    } catch (e) {
      answer.textContent = e.message;
    }
  };
  function setMode(useSource) {
    sourceMode = useSource;
    $('bookMode').setAttribute('aria-pressed', String(!sourceMode));
    $('sourceMode').setAttribute('aria-pressed', String(sourceMode));
    $('archiveSummary').hidden = sourceMode;
    $('checkStatus').innerHTML = sourceMode
      ? `<small>${archiveCount(editions.length)}</small>`
      : badge(s);
    $('checkTitle').innerHTML = info(
      book,
      sourceMode ? { name: tr('Semua edisi', 'All editions') } : type,
    );
    $('inputLabel').textContent = sourceMode
      ? tr('Cek volume asli di semua edisi', 'Check the original volume across all editions')
      : type.bundle
        ? tr('Cek volume dalam set', 'Check a volume in this set')
        : tr('Cek nomor buku edisi ini', 'Check a book number in this edition');
    input.oninput();
    input.focus();
  }
  $('bookMode').onclick = () => setMode(false);
  $('sourceMode').onclick = () => setMode(true);
  setMode(sourceMode);
  btn.onclick = async () => {
    if (busy || btn.hidden || sourceMode) return;
    const n = input.valueAsNumber;
    busy = true;
    try {
      const next = structuredClone(state);
      const vols = type.bundle ? parse($('bundleRange').value, book.total) : [n];
      check(
        vols.includes(n),
        tr('Sertakan volume ', 'Include volume ') + n + tr(' dalam rentang.', ' in the range.'),
      );
      changeQuick(
        next.books.find((b) => b.id === selected),
        next.types,
        vols,
      );
      await save(next);
      state = next;
      render();
      $('volume').value = n;
      $('volume').oninput();
    } catch (e) {
      answer.textContent = e.message;
    } finally {
      busy = false;
    }
  };
}
search.oninput = () => {
  selected = null;
  sourceMode = false;
  render();
};
search.onkeydown = (e) => {
  if (e.key === 'Enter') results.querySelector('button[data-book]')?.click();
};
results.addEventListener('click', (event) => {
  const btn = event.target.closest('[data-book]');
  if (btn) {
    selected = btn.dataset.book;
    sourceMode = btn.hasAttribute('data-source');
    render();
    if (sourceMode) {
      $('volume').value = btn.dataset.source;
      $('volume').oninput();
    }
  }
});
channel.onmessage = async ({ data }) => {
  if (data.offset)
    results.textContent =
      tr('Memuat katalog ', 'Loading catalog ') + Math.round((data.offset * 100) / data.total) + '%';
  else if (!busy) {
    const previous = $('volume')?.value;
    state = await load();
    render();
    if (previous && $('volume')) {
      $('volume').value = previous;
      $('volume').oninput();
    }
  }
};
await initLanguage(() => {
  const volume = $('volume')?.value;
  const range = $('bundleRange')?.value;
  render();
  if (volume && $('volume')) {
    $('volume').value = volume;
    $('volume').oninput();
    if (range !== undefined && $('bundleRange')) $('bundleRange').value = range;
  }
});
try {
  await installCatalog((offset, total) => {
    results.textContent =
      tr('Memuat katalog ', 'Loading catalog ') + Math.round((offset * 100) / total) + '%';
  });
  state = await load();
  render();
} catch (e) {
  results.textContent = e.message;
}

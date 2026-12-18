import { tr } from './i18n.js';
import {
  initial,
  MAX,
  check,
  uid,
  unique,
  titleKey,
  normalize,
  readStates,
  compact,
  bookIndex,
  upgradeLibrary,
} from './model.js';

export function backup(state) {
  return JSON.stringify(
    {
      aplikasi: 'MangaShelf Extension',
      versi: state.archiveVersion === 2 ? 2 : 1,
      diekspor: new Date().toISOString(),
      types: state.types,
      books: state.books,
    },
    null,
    2,
  );
}

function migrate(rows, master) {
  const index = new Map();
  for (const entry of master) {
    for (const key of new Set(entry.names)) {
      if (!key) continue;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(entry);
    }
  }
  const types = initial().types;
  const books = rows.map((m) => {
    let candidates = index.get(normalize(m.judul)) || [];
    if (candidates.length > 1 && m.total_volume) {
      const exact = candidates.filter((c) => c.volumes === m.total_volume);
      if (exact.length) candidates = exact;
    }
    const match = candidates.length === 1 ? candidates[0] : null;
    const vols = m.volume_dimiliki;
    check(
      Array.isArray(vols),
      tr('Data volume web tidak lengkap.', 'Web export is missing volume data.'),
    );
    return {
      id: uid(),
      mal_id: match?.mal_id || null,
      judul: m.judul,
      defaultType: 'regular',
      sourceTotal: match?.volumes || m.total_volume,
      author: m.author || match?.author || '',
      judul_inggris: match?.judul_inggris || '',
      judul_jepang: match?.judul_jepang || '',
      cover_url: m.cover_url || match?.cover_url || '',
      total: m.total_volume,
      manual: true,
      status: m.status_rilis,
      reading: m.status_baca || 'belum',
      rating: m.rating ?? 0,
      note: m.catatan || '',
      added: Date.parse(m.tanggal_tambah) || Date.now(),
      releases: vols.length
        ? [{ id: uid(), type: 'regular', vols, label: '', note: '', quick: true }]
        : [],
    };
  });
  return { books, types };
}
function validId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value);
}
function list(items) {
  check(
    Array.isArray(items) &&
      items.every((x) => x && validId(x.id)) &&
      new Set(items.map((x) => x.id)).size === items.length,
    tr('ID kosong, tidak valid, atau ganda.', 'An ID is missing, invalid, or duplicated.'),
  );
}
const strings = (...args) => args.every((v) => typeof v === 'string');
export function preview(data, master = []) {
  const web = data?.aplikasi === 'MangaShelf';
  check(
    web
      ? data.versi === 1 && Array.isArray(data.judul)
      : [1, 2].includes(data?.versi) && data.aplikasi === 'MangaShelf Extension',
    tr('Pilih JSON MangaShelf versi 1 atau 2.', 'Choose a MangaShelf JSON file in version 1 or 2.'),
  );
  const legacy = !web && data.versi === 1;
  const { books, types } = web ? migrate(data.judul, master) : data;
  list(types);
  list(books);
  const names = new Set();
  for (const t of types) {
    check(
      typeof t.name === 'string' &&
        t.name.trim() &&
        typeof t.bundle === 'boolean' &&
        (t.size === undefined ||
          (!t.bundle && Number.isInteger(t.size) && t.size >= 1 && t.size <= MAX)) &&
        !names.has(normalize(t.name)),
      tr('Jenis rilisan tidak valid.', 'Invalid edition type.'),
    );
    names.add(normalize(t.name));
  }
  check(
    types.some((t) => !t.bundle),
    tr('Perlu satu jenis satuan.', 'At least one numbered edition type is required.'),
  );
  const ids = new Set(),
    manualTitles = new Set();
  let copies = 0;
  for (const b of books) {
    if (b.defaultType !== undefined)
      check(
        types.some((t) => t.id === b.defaultType),
        tr('Jenis rilisan utama tidak ditemukan.', 'The primary edition type was not found.'),
      );
    check(
      strings(b.judul, b.author, b.cover_url, b.note, b.judul_inggris ?? '', b.judul_jepang ?? '') &&
        b.judul.trim() &&
        Number.isFinite(b.added) &&
        typeof b.manual === 'boolean' &&
        Number.isInteger(b.total) &&
        b.total >= 0 &&
        b.total <= MAX &&
        (b.sourceTotal === undefined ||
          (Number.isInteger(b.sourceTotal) && b.sourceTotal >= 0 && b.sourceTotal <= MAX)) &&
        Number.isInteger(b.rating) &&
        b.rating >= 0 &&
        b.rating <= 5 &&
        Object.hasOwn(readStates, b.reading) &&
        ['ongoing', 'tamat'].includes(b.status),
      tr('Data judul tidak valid.', 'Invalid title data.'),
    );
    const suffix = legacy ? '' : ':' + (b.defaultType || 'regular');
    if (b.mal_id !== null) {
      check(
        Number.isSafeInteger(b.mal_id) && b.mal_id > 0 && !ids.has(b.mal_id + suffix),
        tr('ID MAL tidak valid atau berulang.', 'Invalid or duplicate MAL ID.'),
      );
      ids.add(b.mal_id + suffix);
    } else {
      check(
        !manualTitles.has(titleKey(b) + suffix),
        tr('Ada arsip manual ganda.', 'Duplicate manual entry.'),
      );
      manualTitles.add(titleKey(b) + suffix);
    }
    list(b.releases);
    check(
      b.releases.filter((r) => r.quick).length <= 1,
      tr('Ada lebih dari satu rilisan input cepat.', 'Multiple quick entry records found.'),
    );
    for (const r of b.releases) {
      check(
        types.some((t) => t.id === r.type) &&
          (legacy || r.type === (b.defaultType || 'regular')) &&
          strings(r.label, r.note) &&
          Array.isArray(r.vols) &&
          r.vols.length &&
          r.vols.every((n) => Number.isInteger(n) && n > 0 && n <= (b.total || MAX)),
        tr('Periksa jenis dan nomor rilisan untuk ', 'Check the edition and numbers for ') +
          b.judul +
          '.',
      );
      if (r.quick)
        check(
          r.quick === true &&
            (!b.defaultType || r.type === b.defaultType) &&
            !r.label &&
            !r.note &&
            !types.find((t) => t.id === r.type).bundle,
          tr(
            'Rilisan input cepat harus berupa satuan tanpa label dan catatan.',
            'A quick entry must be a numbered edition without a label or notes.',
          ),
        );
      r.vols = unique(r.vols);
      copies++;
    }
  }
  if (legacy) {
    const upgraded = upgradeLibrary({ books, types }, master);
    return { ...upgraded, web, copies };
  }
  return { books, types, web, copies };
}
export function merge(state, source, replace) {
  if (replace) {
    state.types = source.types;
    state.books = source.books;
    state.notices = [];
    return;
  }
  const mapped = new Map();
  for (const type of source.types) {
    let found = state.types.find((t) => normalize(t.name) === normalize(type.name));
    check(
      !found || (found.bundle === type.bundle && (found.size || 1) === (type.size || 1)),
      tr('Konflik jenis ', 'Conflicting edition type: ') +
        type.name +
        tr('. Ubah nama jenis sebelum menggabungkan.', '. Rename the type before merging.'),
    );
    if (!found) {
      found = { ...type, id: uid() };
      state.types.push(found);
    }
    mapped.set(type.id, found.id);
  }
  const index = bookIndex(state.books);
  for (const b of source.books) {
    const imported = {
      ...b,
      id: uid(),
      defaultType: mapped.get(b.defaultType ?? b.releases.find((r) => r.quick)?.type),
      releases: b.releases.map((r) => ({
        ...r,
        type: mapped.get(r.type),
        quick: !!r.quick,
      })),
    };
    if (index.find(imported)) continue;
    index.add(imported);
    state.books.push(imported);
  }
}
export function csv(rows) {
  const cell = (value) => {
    const s = String(value ?? '');
    return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
export function exportRows(views, types) {
  return [
    [
      tr('Judul', 'Title'),
      tr('Penulis', 'Author'),
      'Status',
      tr('Volume asli', 'Original volumes'),
      tr('Total edisi', 'Edition total'),
      tr('Dimiliki', 'Owned'),
      tr('Kurang', 'Missing'),
      tr('Buku fisik', 'Physical books'),
      tr('Duplikat', 'Duplicate'),
      tr('Status baca', 'Reading status'),
      'Rating',
      tr('Catatan', 'Notes'),
      tr('Jenis rilisan utama', 'Primary edition'),
      tr('Rilisan', 'Records'),
      tr('URL sampul', 'Cover URL'),
    ],
    ...views.map(({ b, s }) => [
      b.judul,
      b.author,
      tr(b.status, b.status === 'tamat' ? 'Finished' : 'Ongoing'),
      b.sourceTotal || 0,
      b.total,
      compact(s.owned),
      compact(s.missing),
      s.count,
      compact(s.doubles),
      readStates[b.reading],
      b.rating || '',
      b.note,
      types.find((t) => t.id === b.defaultType)?.name || '',
      b.releases
        .map((r) =>
          [types.find((t) => t.id === r.type).name, r.label, compact(r.vols), r.note]
            .filter(Boolean)
            .join(' · '),
        )
        .join('\n'),
      b.cover_url,
    ]),
  ];
}

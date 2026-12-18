import { tr } from './i18n.js';
export const MAX = 1000;
export const readStates = {
  get belum() {
    return tr('Belum dibaca', 'Unread');
  },
  get sedang() {
    return tr('Sedang dibaca', 'Reading');
  },
  get selesai() {
    return tr('Selesai', 'Finished');
  },
  get dihentikan() {
    return tr('Dihentikan', 'Dropped');
  },
};
export const completion = {
  get kosong() {
    return tr('Kosong', 'Empty');
  },
  get lengkap() {
    return tr('Lengkap', 'Complete');
  },
  get terbaru() {
    return tr('Terbaru', 'Up to date');
  },
  get bolong() {
    return tr('Ada bolong', 'Has gaps');
  },
  get berurutan() {
    return tr('Berurutan', 'Consecutive');
  },
  get belum() {
    return tr('Belum sampai akhir / terbaru', 'Behind');
  },
};
export const uid = () => crypto.randomUUID();
export const initial = () => ({
  archiveVersion: 2,
  rev: 0,
  created: Date.now(),
  exported: 0,
  notices: [],
  books: [],
  types: [
    { id: 'regular', name: 'Tankobon', bundle: false },
    { id: 'bind', name: 'Bind-up 2-in-1', bundle: false, size: 2 },
    { id: 'omnibus', name: 'Omnibus 3-in-1', bundle: false, size: 3 },
    { id: 'perfect', name: 'Kanzenban / Perfect Edition', bundle: false },
    { id: 'hardcover', name: 'Aizoban / Hardcover Deluxe', bundle: false },
    { id: 'box', name: 'Box set', bundle: true },
  ],
});
export const normalize = (value) =>
  (value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
export const titleKey = (m) => normalize(m.judul) || m.judul.trim();
export const searchKey = (m) => normalize([m.judul, m.judul_inggris, m.judul_jepang, m.author].join(' '));
export const numbers = (n) => Array.from({ length: n }, (_, i) => i + 1);
export const unique = (a) => [...new Set(a)].sort((a, b) => a - b);
export const releaseState = (m) => (/^finished$/i.test(m.status_mal) ? 'tamat' : 'ongoing');
export const bookTotal = (sourceTotal, type) => Math.ceil(sourceTotal / (type.size || 1));
export const typeLabel = (t) =>
  t.bundle
    ? tr('Gabungan manual', 'Manual set')
    : t.size > 1
      ? t.size + tr(' volume per buku', ' volumes per book')
      : tr('Satuan', 'Single volume');
export function coverage(book, type, n) {
  if (!type.size || type.size === 1) return '';
  const first = (n - 1) * type.size + 1;
  const last = Math.min(n * type.size, book.sourceTotal || Infinity);
  return first > last
    ? ''
    : tr('Volume asli ', first === last ? 'Original volume ' : 'Original volumes ') +
        first +
        (first === last ? '' : '–' + last);
}

// Match alternate titles by MAL ID. Link a manual title only when its name
// is unambiguous (a series and a one-shot can share the same name).
export function editionGroups(books) {
  const byName = new Map();
  for (const b of books) {
    if (!b.mal_id) continue;
    const name = titleKey(b);
    if (!byName.has(name)) byName.set(name, b.mal_id);
    else if (byName.get(name) !== b.mal_id) byName.set(name, null);
  }
  const groups = new Map();
  const forBook = new Map();
  for (const b of books) {
    const key = b.mal_id || byName.get(titleKey(b)) || titleKey(b);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    group.push(b);
    forBook.set(b.id, group);
  }
  return forBook;
}

export function originalVolume(editions, types, volume) {
  checkNumber(volume);
  const matches = [];
  for (const book of editions) {
    const type = defaultType(book, types);
    // Manual sets already store the original numbers they contain.
    const number = type.bundle ? volume : bookTotal(volume, type);
    if (book.total && number > book.total) continue;
    if (type.size > 1 && book.sourceTotal && volume > book.sourceTotal) continue;
    const owners = book.releases.filter((r) => r.vols.includes(number));
    if (!owners.length) continue;
    matches.push({ book, type, number, owners });
  }
  return matches;
}

export function parseVolumeSearch(text) {
  const match = text.trim().match(/^(.+?)\s+vol(?:ume)?\.?\s*(\d+)$/i);
  return match ? { title: match[1].trim(), volume: Number(match[2]) } : null;
}
export function check(condition, message) {
  if (!condition) throw Error(message);
}
export function checkNumber(n, min = 1) {
  check(
    Number.isInteger(n) && n >= min && n <= MAX,
    tr(`Isi bilangan bulat dari ${min} sampai ${MAX}.`, `Enter a whole number from ${min} to ${MAX}.`),
  );
}
export function parse(text, total = 0) {
  const parts = text
    .trim()
    .replace(/\s*[-–—]\s*/g, '-')
    .split(/[\s,]+/)
    .filter(Boolean);
  check(parts.length, tr('Isi nomor volume.', 'Enter a volume number.'));
  const set = new Set();
  for (const part of parts) {
    check(
      /^\d+(-\d+)?$/.test(part),
      tr('Gunakan format 1-20, 25, 30-44.', 'Use the format 1-20, 25, 30-44.'),
    );
    const [from, to = from] = part.split('-').map(Number);
    checkNumber(from);
    checkNumber(to);
    check(from <= to, tr(`Rentang ${part} terbalik.`, `Range ${part} is reversed.`));
    check(
      !total || to <= total,
      tr(
        `Nomor ${to} melebihi total ${total}. Naikkan total dulu.`,
        `Number ${to} exceeds the total of ${total}. Increase the total first.`,
      ),
    );
    for (let n = from; n <= to; n++) set.add(n);
  }
  return unique(set);
}
export function compact(values) {
  const sorted = unique(values),
    spans = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    while (sorted[i + 1] === sorted[i] + 1) i++;
    spans.push(a === sorted[i] ? String(a) : a + '-' + sorted[i]);
  }
  return spans.join(', ');
}
export function stats(book, types) {
  const owners = new Map(),
    physical = new Map();
  for (const r of book.releases) {
    const count = types.find((t) => t.id === r.type).bundle ? 1 : r.vols.length;
    physical.set(r.type, (physical.get(r.type) || 0) + count);
    for (const n of r.vols) {
      if (!owners.has(n)) owners.set(n, []);
      owners.get(n).push(r);
    }
  }
  const owned = unique(owners.keys()),
    high = owned.at(-1) || 0,
    limit = Math.max(book.total, high);
  const missing = numbers(limit).filter((n) => !owners.has(n));
  const doubles = owned.filter((n) => owners.get(n).length > 1);
  let key;
  if (!owned.length) key = 'kosong';
  else if (book.total && !missing.length) key = book.status === 'tamat' ? 'lengkap' : 'terbaru';
  else if (missing[0] < high) key = 'bolong';
  else key = book.total ? 'belum' : 'berurutan';
  let label = completion[key];
  if (key === 'berurutan') label += tr(' sampai nomor ', ' through no. ') + high;
  if (key === 'belum')
    label =
      book.status === 'tamat'
        ? tr('Belum sampai akhir', 'Incomplete')
        : tr('Belum sampai terbaru', 'Behind');
  const summary = missing.length
    ? tr('Belum punya: ', 'Missing: ') + compact(missing)
    : book.total
      ? tr('Semua nomor dimiliki.', 'Nothing missing.')
      : high
        ? tr('Berurutan sampai nomor ', 'Complete through no. ') +
          high +
          tr('. Total belum diketahui.', '. Total unknown.')
        : tr('Belum ada buku yang dimiliki.', 'No books owned yet.');
  return {
    type: defaultType(book, types),
    key,
    label,
    summary,
    owned,
    high,
    limit,
    missing,
    doubles,
    owners,
    physical,
    count: [...physical.values()].reduce((a, b) => a + b, 0),
  };
}
export function defaultType(book, types) {
  const id = book.defaultType ?? book.releases?.find((r) => r.quick)?.type;
  return types.find((t) => t.id === id) ?? types.find((t) => !t.bundle);
}
// Version 1 mixed several editions on one card. Retain the marked numbers
// exactly, including gaps and duplicate copies, and split by actual type.
export function upgradeLibrary(state, master = []) {
  if (state.archiveVersion === 2) return state;
  const byId = new Map(master.map((m) => [m.mal_id, m.volumes]));
  const aliases = {
    bind: ['bind up', 'bind up 2 in 1', 'bind up 2in1', 'bindup'],
    omnibus: ['omnibus', 'omnibus 3 in 1', 'omnibus 3in1'],
    perfect: ['perfect edition', 'kanzenban', 'kanzenban perfect edition'],
    hardcover: ['hardcover', 'aizoban', 'hardcover deluxe', 'aizoban hardcover deluxe'],
  };
  for (const preset of initial().types.filter((t) => aliases[t.id])) {
    const found =
      state.types.find((t) => normalize(t.name) === normalize(preset.name)) ||
      state.types.find((t) => aliases[preset.id].includes(normalize(t.name)));
    if (found) Object.assign(found, { ...preset, id: found.id });
    else
      state.types.push({
        ...preset,
        id: state.types.some((t) => t.id === preset.id) ? uid() : preset.id,
      });
  }
  state.books = state.books.flatMap((book) => {
    const groups = new Map();
    for (const r of book.releases) {
      if (!groups.has(r.type)) groups.set(r.type, []);
      groups.get(r.type).push(r);
    }
    if (!groups.size) groups.set(defaultType(book, state.types).id, []);
    const ids = [...groups.keys()].sort(
      (a, b) => Number(b === book.defaultType) - Number(a === book.defaultType),
    );
    return ids.map((id, i) => {
      const type = state.types.find((t) => t.id === id);
      let releases = groups.get(id);
      const high = releases.reduce((n, r) => Math.max(n, ...r.vols), 0);
      const original = byId.get(book.mal_id) || 0;
      const sourceTotal = original || (book.manual && type.size > 1 ? 0 : book.total);
      const computed = bookTotal(sourceTotal, type);
      const keep = (book.manual && book.total !== original) || computed < high || !computed;
      // Unlabelled non-overlapping old bind-ups can use the numbered grid directly.
      if (type.size > 1 && releases.length && releases.every((r) => !r.label && !r.note)) {
        const vols = releases.flatMap((r) => r.vols);
        if (new Set(vols).size === vols.length)
          releases = [{ ...releases[0], vols: unique(vols), quick: true }];
      }
      return {
        ...book,
        id: i ? uid() : book.id,
        defaultType: id,
        releases,
        sourceTotal,
        manual: keep ? book.manual || computed < high : false,
        total: keep ? book.total : computed,
      };
    });
  });
  state.archiveVersion = 2;
  return state;
}
export function changeQuick(book, types, vols, mode = 'add') {
  // Quick actions never split a bundle or alter a labeled release.
  for (const n of vols) {
    checkNumber(n);
    check(
      !book.total || n <= book.total,
      tr('Naikkan total di arsip dulu.', 'Increase the total in this entry first.'),
    );
  }
  const type = defaultType(book, types);
  if (type.bundle) {
    check(
      mode === 'add' && vols.length,
      tr(
        'Edit rilisan untuk mengubah isi buku gabungan.',
        'Edit the record to change the contents of a set.',
      ),
    );
    const used = new Set(book.releases.flatMap((r) => r.vols));
    check(
      !vols.some((n) => used.has(n)),
      tr(
        'Ada volume yang sudah dimiliki. Gunakan Tambah catatan untuk mencatat salinan lain.',
        'You already own some of these volumes. Use Add record to track another copy.',
      ),
    );
    book.releases.push({
      id: uid(),
      type: type.id,
      vols: unique(vols),
      label: '',
      note: '',
      quick: false,
    });
    return;
  }
  const auto = book.releases.find((r) => r.quick && r.type === type.id);
  const others = book.releases.filter((r) => r !== auto);
  const used = new Set(others.flatMap((r) => r.vols));
  if (mode === 'remove')
    check(
      !vols.some((v) => used.has(v)),
      tr(
        'Volume ini tercatat di rilisan lain. Edit rilisan tersebut.',
        'This volume belongs to another record. Edit that record instead.',
      ),
    );
  const next =
    mode === 'remove'
      ? (auto?.vols || []).filter((v) => !vols.includes(v))
      : unique([...(mode === 'replace' ? [] : auto?.vols || []), ...vols.filter((v) => !used.has(v))]);
  if (next.length)
    others.push({ id: auto?.id || uid(), type: type.id, vols: next, label: '', note: '', quick: true });
  book.releases = others;
}
// Keep different MAL works with the same title distinct, e.g. a series and a one-shot.
export function bookIndex(books) {
  const ids = new Map(),
    manual = new Map(),
    titles = new Map();
  function add(b) {
    const key = titleKey(b);
    for (const suffix of new Set(['', b.defaultType || ''])) {
      if (b.mal_id) ids.set(b.mal_id + ':' + suffix, b);
      else manual.set(key + '\0' + suffix, b);
      titles.set(key + '\0' + suffix, b);
    }
  }
  books.forEach(add);
  return {
    add,
    find(m) {
      const suffix = m.defaultType || '';
      const key = titleKey(m) + '\0' + suffix;
      return m.mal_id ? ids.get(m.mal_id + ':' + suffix) || manual.get(key) : titles.get(key);
    },
  };
}
export function matchBook(books, m) {
  return bookIndex(books).find(m);
}
export function applyTotals(state, master) {
  const index = new Map(master.map((m) => [m.mal_id, m.volumes]));
  for (const b of state.books) {
    const original = index.get(b.mal_id);
    if (!original || original > MAX) continue;
    b.sourceTotal = original;
    const type = defaultType(b, state.types);
    const next = bookTotal(original, type);
    if (b.manual || next === b.total) continue;
    const s = stats(b, state.types);
    if (next < s.high) continue;
    state.notices.push({
      title: b.judul,
      edition: type.name,
      before: b.total,
      after: next,
      missing: next - s.owned.length,
    });
    b.total = next;
  }
}
// Normalization strips tabs and line breaks. Tab-delimited title fields allow
// exact/prefix ranking without splitting every title on each keystroke.
export function packChunk(items) {
  const keys = items.map((m) => {
    const names = [m.judul, m.judul_inggris, m.judul_jepang].filter(Boolean).map(normalize);
    return '\t' + names.join('\t') + '\t|' + normalize(m.author);
  });
  return {
    ids: Uint32Array.from(items, (m) => m.mal_id),
    keys: keys.join('\n'),
    // IndexedDB can return a Blob handle without reading its contents.
    records: new Blob([items.map((m) => JSON.stringify(m)).join('\n')]),
  };
}

export class Catalog {
  constructor(chunks) {
    this.chunks = chunks.map(({ ids, keys, records }) => ({
      ids,
      keys: keys.split('\n'),
      records,
    }));
  }
  async byId(id) {
    for (const chunk of this.chunks) {
      const index = chunk.ids.indexOf(id);
      if (index !== -1) return this.row(chunk, index);
    }
  }
  async row(chunk, index) {
    // Simultaneous matches from one block share a single read.
    chunk.rows ??= chunk.records.text().then((text) => text.split('\n'));
    return JSON.parse((await chunk.rows)[index]);
  }
  async forMigration() {
    // Only web backup migration needs all titles and their metadata.
    const groups = await Promise.all(
      this.chunks.map(async (chunk) => {
        const records = await chunk.records.text();
        return records.split('\n').map((record, i) => ({
          ...JSON.parse(record),
          names: chunk.keys[i].split('\t').slice(1, -1),
        }));
      }),
    );
    return groups.flat();
  }
}

export async function searchCatalog(catalog, query, limit = 24) {
  const q = normalize(query);
  if (!q) return [];
  const [first, ...rest] = q.split(' ');
  const prefix = '\t' + q;
  const exact = prefix + '\t';
  const results = [[], [], [], []];
  for (const chunk of catalog.chunks) {
    for (let i = 0; i < chunk.keys.length; i++) {
      const text = chunk.keys[i];
      if (!text.includes(first) || (rest.length && !rest.every((w) => text.includes(w)))) continue;
      const grade = text.includes(exact) ? 0 : text.includes(prefix) ? 1 : text.includes(q) ? 2 : 3;
      if (results[grade].length < limit) results[grade].push([chunk, i]);
    }
  }
  return Promise.all(
    results
      .flat()
      .slice(0, limit)
      .map(([chunk, index]) => catalog.row(chunk, index)),
  );
}

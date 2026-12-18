import { test } from 'node:test';
import { Catalog, packChunk } from '../src/model.js';
import assert from 'node:assert/strict';
import {
  initial,
  stats,
  changeQuick,
  defaultType,
  bookTotal,
  coverage,
  editionGroups,
  originalVolume,
  parseVolumeSearch,
  upgradeLibrary,
  parse,
  compact,
  normalize,
  applyTotals,
  searchCatalog,
} from '../src/model.js';
import { backup, preview, merge, csv, exportRows } from '../src/backup.js';
import { setLanguage, archiveCount, formatNotice } from '../src/i18n.js';

const { types } = initial();
const book = () => ({
  id: 'm',
  mal_id: 11,
  judul: 'Naruto',
  total: 72,
  manual: false,
  status: 'tamat',
  added: 100,
  author: '',
  reading: 'belum',
  rating: 0,
  note: '',
  cover_url: '',
  releases: [],
});

test('Ranges, gaps and invalid input', () => {
  const values = parse('1 - 20, 25 30–44, 25,44');
  assert.equal(compact(values), '1-20, 25, 30-44');
  assert.equal(values.length, 36);
  for (const bad of ['0', '1.5', '1, 5-2', '-2', '1001', '', ',', '1-2-3'])
    assert.throws(() => parse(bad));
  assert.throws(() => parse('1-30', 29));
});
test('Original volume lookup groups editions, respects explicit sets and excludes unrelated works', () => {
  const make = (type, vols) => ({
    ...book(),
    id: type,
    defaultType: type,
    sourceTotal: 72,
    releases: [{ type, vols }],
  });
  const bind = make('bind', [13]),
    omnibus = make('omnibus', [9]),
    box = make('box', [24, 25, 27]);
  const other = { ...make('regular', [25]), mal_id: 6444 };
  const groups = editionGroups([bind, omnibus, box, other]);
  const find = (n) => originalVolume(groups.get('bind'), types, n).map((x) => [x.type.id, x.number]);
  assert.deepEqual(find(25), [
    ['bind', 13],
    ['omnibus', 9],
    ['box', 25],
  ]);
  assert.deepEqual(find(26), [
    ['bind', 13],
    ['omnibus', 9],
  ]);
  assert.deepEqual(find(28), []);
  assert.deepEqual(parseVolumeSearch('Naruto volume 25'), { title: 'Naruto', volume: 25 });
  assert.deepEqual(parseVolumeSearch('Naruto Vol. 25'), { title: 'Naruto', volume: 25 });
  assert.equal(parseVolumeSearch('20th Century Boys'), null);
  const last = { ...make('omnibus', [12]), sourceTotal: 34, total: 12 };
  assert.equal(originalVolume([last], types, 34).length, 1);
  assert.equal(originalVolume([last], types, 35).length, 0);
});
test('All completion states and unknown total', () => {
  const m = book();
  const key = () => stats(m, types).key;
  assert.equal(key(), 'kosong');
  changeQuick(m, types, [1, 3]);
  assert.equal(key(), 'bolong');
  changeQuick(m, types, [2]);
  assert.equal(key(), 'belum');
  m.total = 0;
  assert.equal(key(), 'berurutan');
  m.total = 3;
  assert.equal(key(), 'lengkap');
  m.status = 'ongoing';
  assert.equal(key(), 'terbaru');
  changeQuick(m, types, [2], 'remove');
  assert.deepEqual(stats(m, types).missing, [2]);
  changeQuick(m, types, [1], 'replace');
  assert.deepEqual(stats(m, types).owned, [1]);
});
test('Manual box sets count once and stay intact on a quick edit', () => {
  const m = book();
  changeQuick(m, types, parse('1-20'));
  m.releases.push({ type: 'box', vols: [20, 21, 22] });
  const view = stats(m, types);
  assert.deepEqual(view.doubles, [20]);
  assert.equal(view.count, 21);
  assert.equal(view.owned.length, 22);
  assert.throws(() => changeQuick(m, types, [21], 'remove'));
  changeQuick(m, types, [], 'replace');
  assert.deepEqual(stats(m, types).owned, [20, 21, 22]);
});
test('Catalog normalization and alternative titles', async () => {
  assert.equal(normalize('  Ōda! Éiichiro '), 'oda eiichiro');
  const a = {
    mal_id: 13,
    judul: 'One Piece',
    judul_jepang: 'ワンピース',
    author: 'Oda Eiichiro',
  };
  const catalog = new Catalog([packChunk([a])]);
  assert.deepEqual(await searchCatalog(catalog, 'ワンピース'), [a]);
  assert.deepEqual(await searchCatalog(catalog, 'Eiichiro Oda'), [a]);
  assert.deepEqual(await catalog.byId(13), a);
  assert.deepEqual((await catalog.forMigration())[0].names, ['one piece', 'ワンピース'].map(normalize));
});
test('Numbered editions round up, cap the last book and refresh from original totals', () => {
  const state = initial();
  for (const [id, total] of [
    ['regular', 34],
    ['bind', 17],
    ['omnibus', 12],
    ['perfect', 34],
    ['hardcover', 34],
  ]) {
    const type = types.find((t) => t.id === id);
    assert.equal(bookTotal(34, type), total);
    assert.equal(bookTotal(0, type), 0);
    const m = { ...book(), id, sourceTotal: 34, total, defaultType: id };
    changeQuick(m, types, [1, total]);
    assert.equal(stats(m, types).count, 2);
    if (id === 'omnibus') assert.equal(coverage(m, type, 12), 'Volume asli 34');
    state.books.push(m);
  }
  const copy = initial();
  const source = preview(JSON.parse(backup(state)));
  merge(copy, source, false);
  merge(copy, source, false);
  assert.equal(copy.books.length, 5);
  applyTotals(copy, [{ mal_id: 11, volumes: 35 }]);
  assert.deepEqual(
    copy.books.map((m) => m.total),
    [35, 18, 12, 35, 35],
  );
  assert.equal(copy.books[1].sourceTotal, 35);
});
test('Legacy Naruto, mixed archives and custom aliases keep numbers without double division', () => {
  const old = {
    types: [
      { id: 'regular', name: 'Tankobon', bundle: false },
      { id: 'bind', name: 'Bind-up', bundle: true },
      { id: 'u', name: 'Omnibus', bundle: true },
      { id: 'p', name: 'Kanzenban / Perfect Edition', bundle: false },
      { id: 'h', name: 'Aizoban / Hardcover Deluxe', bundle: false },
    ],
    books: [
      {
        ...book(),
        total: 36,
        manual: true,
        defaultType: 'regular',
        releases: [
          { id: 'a', type: 'bind', vols: parse('1-23'), label: '', note: '' },
          { id: 'b', type: 'bind', vols: [25], label: '', note: '' },
        ],
      },
    ],
  };
  const master = [{ mal_id: 11, volumes: 72 }];
  const data = upgradeLibrary(structuredClone(old), master);
  assert.equal(data.books.length, 1);
  assert.equal(data.types.length, 5);
  assert.equal(data.types.find((t) => t.id === 'u').size, 3);
  const m = data.books[0];
  assert.equal(m.total, 36);
  assert.equal(m.defaultType, 'bind');
  assert.equal(stats(m, data.types).count, 24);
  assert.equal(stats(m, data.types).summary, 'Belum punya: 24, 26-36');
  assert.deepEqual(upgradeLibrary(data, master), data);
  old.books[0].releases.push({ id: 'c', type: 'regular', vols: [1], label: 'Signed', note: 'ok' });
  old.books[0].manual = false;
  old.books[0].total = 72;
  const migrated = preview(JSON.parse(backup(old)), master);
  assert.deepEqual(
    migrated.books.map((b) => b.total),
    [72, 36],
  );
  assert.equal(migrated.books[0].releases[0].note, 'ok');
});
test('Search ranks exact matches above prefixes and limits metadata reads', async () => {
  const other = packChunk([{ mal_id: 1, judul: 'Other manga' }]);
  other.records.text = () => {
    throw Error('nonmatching block was read');
  };
  const matching = packChunk([
    { mal_id: 2, judul: 'The Naruto series' },
    { mal_id: 3, judul: 'Naruto Gaiden' },
    { mal_id: 4, judul: 'Naruto' },
  ]);
  const catalog = new Catalog([other, matching]);
  assert.deepEqual(
    (await searchCatalog(catalog, 'naruto', 2)).map((m) => m.mal_id),
    [4, 3],
  );
  assert.deepEqual(await searchCatalog(catalog, ' '), []);
  assert.deepEqual(await searchCatalog(catalog, '<script>'), []);
});
test('Catalog updates preserve manual totals and ownership', () => {
  const state = initial();
  const m = book();
  state.books = [m];
  applyTotals(state, [{ mal_id: 11, volumes: 73 }]);
  assert.equal(m.total, 73);
  assert.equal(state.notices.length, 1);
  changeQuick(m, types, [72]);
  applyTotals(state, [{ mal_id: 11, volumes: 60 }]);
  assert.equal(m.total, 73);
  m.manual = true;
  applyTotals(state, [{ mal_id: 11, volumes: 99 }]);
  assert.equal(m.total, 73);
});
test('Web migration matches ambiguous titles by total and preserves reading details', () => {
  const data = {
    aplikasi: 'MangaShelf',
    versi: 1,
    judul: [
      {
        judul: 'Naruto',
        author: 'Masashi Kishimoto',
        total_volume: 72,
        status_rilis: 'tamat',
        status_baca: 'sedang',
        rating: 4,
        volume_dimiliki: [1, 2, 5],
      },
    ],
  };
  const source = preview(data, [
    { names: ['naruto'], mal_id: 11, volumes: 72 },
    { names: ['naruto'], mal_id: 6444, volumes: 0 },
  ]);
  const state = initial();
  merge(state, source, false);
  merge(state, source, false);
  assert.equal(state.books.length, 1);
  const m = state.books[0];
  assert.equal(m.mal_id, 11);
  assert.equal(m.reading, 'sedang');
  assert.equal(m.rating, 4);
  assert.deepEqual(stats(m, state.types).owned, [1, 2, 5]);
});
test('JSON round-trip and malformed input', () => {
  const m = book();
  changeQuick(m, types, [1, 4]);
  const data = JSON.parse(backup({ ...initial(), books: [m] }));
  assert.deepEqual(preview(data).books, [m]);
  data.books[0].releases[0].vols = [1001];
  assert.throws(() => preview(data));
  assert.throws(() => preview({ aplikasi: 'MangaShelf', versi: 2 }));
  assert.throws(() => preview({ ...data, books: [{ ...book(), id: '"><script>' }] }));
});
test('Language changes only affect display strings and spreadsheet labels', () => {
  const m = { ...book(), judul: 'Judul', note: 'Belum dibaca', defaultType: 'regular' };
  const state = { ...initial(), books: [m] };
  state.types[0].name = 'Koleksi';
  changeQuick(m, state.types, [1]);
  applyTotals(state, [{ mal_id: 11, volumes: 73 }]);
  const stored = structuredClone(state);
  const rows = () => exportRows([{ b: m, s: stats(m, state.types) }], state.types);
  try {
    setLanguage('en');
    assert.equal(archiveCount(1), '1 entry');
    assert.equal(archiveCount(0), '0 entries');
    assert.equal(formatNotice(state.notices[0]), 'Judul · Koleksi · total 72 → 73, missing 72');
    assert.equal(stats(m, state.types).summary, 'Missing: 2-73');
    const [header, row] = rows();
    assert.equal(header[0], 'Title');
    assert.equal(row[0], 'Judul');
    assert.equal(row[2], 'Finished');
    assert.equal(row[9], 'Unread');
    assert.equal(row[11], 'Belum dibaca');
    assert.equal(row[12], 'Koleksi');
    assert.deepEqual(preview(JSON.parse(backup(state))).books, stored.books);
    assert.throws(() => parse('3-2'), /is reversed/);
  } finally {
    setLanguage('id');
  }
  assert.equal(rows()[1][9], 'Belum dibaca');
  assert.equal(stats(m, state.types).summary, 'Belum punya: 2-73');
  assert.deepEqual(state, stored);
});
test('CSV escaping and spreadsheet formula protection', () => {
  assert.equal(csv([['=1', 'a"b', '1, 2']]), '\ufeff"\'=1","a""b","1, 2"');
});
test('Custom release defaults survive JSON merge even with no initial volumes', () => {
  for (const bundle of [false, true]) {
    const data = initial();
    data.types.push({ id: 'custom', name: 'Edisi khusus', bundle });
    data.books.push({ ...book(), defaultType: 'custom' });
    const state = initial();
    merge(state, preview(JSON.parse(backup(data))), false);
    const m = state.books[0];
    assert.notEqual(m.defaultType, 'custom');
    assert.equal(defaultType(m, state.types).name, 'Edisi khusus');
    assert.equal(stats(m, state.types).count, 0);
    changeQuick(m, state.types, [1, 2, 3]);
    changeQuick(m, state.types, [4, 5]);
    assert.equal(stats(m, state.types).count, bundle ? 2 : 5);
    assert.ok(m.releases.every((r) => r.type === m.defaultType));
    if (bundle) assert.throws(() => changeQuick(m, state.types, [5, 6]));
    const copy = preview(JSON.parse(backup(state)));
    assert.deepEqual(copy.books, state.books);
  }
});

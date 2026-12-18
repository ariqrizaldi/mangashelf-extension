import { tr } from './i18n.js';
import { initial, applyTotals, Catalog, packChunk, upgradeLibrary } from './model.js';

const opened = new Promise((resolve, reject) => {
  const req = indexedDB.open('MangaShelf', 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('settings');
    req.result.createObjectStore('master_manga');
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export const channel = new BroadcastChannel('mangashelf');
export const meta = fetch(chrome.runtime.getURL('meta.json')).then((r) => r.json());

async function transaction(stores, mode, fn) {
  const db = await opened;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const get = (name) => tx.objectStore(name);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || Error(tr('Penyimpanan dibatalkan.', 'Save canceled.')));
    result = fn(get('settings'), stores.includes('master_manga') ? get('master_manga') : null, tx);
  });
}
async function read(key) {
  return (await transaction(['settings'], 'readonly', (s) => s.get(key))).result;
}
export async function load() {
  const state = (await read('library')) || initial();
  if (state.archiveVersion === 2) return state;
  return navigator.locks.request('mangashelf-archives', async () => {
    const current = await read('library');
    if (current.archiveVersion === 2) return current;
    const entries = await catalog();
    const ids = [...new Set(current.books.map((b) => b.mal_id).filter(Boolean))];
    const master = (await Promise.all(ids.map((id) => entries.byId(id)))).filter(Boolean);
    const next = upgradeLibrary(structuredClone(current), master);
    next.rev++;
    next.legacyBackup = true;
    if (current.books.length)
      next.notices.push(
        'Setiap jenis rilisan kini punya kartu sendiri. Nomor lama dipertahankan sebagai nomor buku. Periksa edisi gabungan di rak. Cadangan lama tersedia di Data & backup.',
      );
    await transaction(['settings'], 'readwrite', (settings, _, tx) => {
      const check = settings.get('library');
      check.onsuccess = () => {
        if (check.result.rev !== current.rev) return tx.abort();
        settings.put(current, 'beforeArchives');
        settings.put(next, 'library');
      };
    });
    return next;
  });
}
export const legacyBackup = () => read('beforeArchives');
export async function save(state) {
  const next = { ...state, rev: state.rev + 1 };
  let stale = false;
  await transaction(['settings'], 'readwrite', (s) => {
    const request = s.get('library');
    request.onsuccess = () => {
      if ((request.result?.rev || 0) !== state.rev) stale = true;
      else s.put(next, 'library');
    };
  });
  if (stale)
    throw Error(
      tr(
        'Koleksi berubah di jendela lain. Muat ulang sebelum menyimpan.',
        'Your collection changed in another window. Reload before saving.',
      ),
    );
  state.rev = next.rev;
  channel.postMessage('library');
}
export const currentVersion = () => read('version');
const stores = ['settings', 'master_manga'];
const chunkSize = 1500;
let loaded;
export async function catalog() {
  const version = await currentVersion();
  if (!version) return new Catalog([]);
  if (loaded?.version !== version) {
    const req = await transaction(stores, 'readonly', (_, m) =>
      m.getAll(IDBKeyRange.bound([version, 0], [version, Infinity])),
    );
    loaded = { version, items: new Catalog(req.result) };
  }
  return loaded.items;
}

// Convert v1.0.0 catalog blocks in place. The library is in a separate store.
async function upgradeIndex(version) {
  const range = IDBKeyRange.bound([version, 0], [version, Infinity]);
  await transaction(stores, 'readwrite', (settings, master) => {
    const cursor = master.openCursor(range);
    cursor.onsuccess = () => {
      const entry = cursor.result;
      if (!entry) {
        settings.put(version, 'packedVersion');
        return;
      }
      if (Array.isArray(entry.value)) {
        entry.update(packChunk(entry.value.map(({ names, key, ...m }) => m)));
      }
      entry.continue();
    };
  });
}

// Only publish the new version after all chunks and collection changes commit.
export function installCatalog(progress = () => {}, upgrade = false) {
  return navigator.locks.request('mangashelf-catalog', async () => {
    const info = await meta;
    const version = await currentVersion();
    const checkpoint = await read('checkpoint');
    if (version && (await read('packedVersion')) !== version) await upgradeIndex(version);
    if (version >= info.versi || (version && !upgrade && checkpoint?.version !== info.versi)) return;
    let offset = checkpoint?.version === info.versi && checkpoint.packed ? checkpoint.offset : 0;
    progress(offset, info.jumlah);
    const response = await fetch(chrome.runtime.getURL('master-manga.json'));
    const bundle = await response.json();
    if (bundle.meta.versi !== info.versi || bundle.data.length !== info.jumlah)
      throw Error(tr('Versi berkas katalog tidak cocok.', 'The catalog file versions do not match.'));
    while (offset < info.jumlah) {
      const chunk = bundle.data.slice(offset, offset + chunkSize);
      const packed = packChunk(chunk);
      await transaction(stores, 'readwrite', (s, m) => {
        m.put(packed, [info.versi, offset]);
        s.put({ version: info.versi, packed: true, offset: offset + chunk.length }, 'checkpoint');
      });
      offset += chunk.length;
      progress(offset, info.jumlah);
      channel.postMessage({ offset, total: info.jumlah });
    }
    await transaction(stores, 'readwrite', (s, m) => {
      const req = s.get('library');
      req.onsuccess = () => {
        const state = req.result || initial();
        if (version) applyTotals(state, bundle.data);
        state.rev++;
        s.put(state, 'library');
        s.put(info.versi, 'version');
        s.put(info.versi, 'packedVersion');
        s.delete('checkpoint');
        m.delete(IDBKeyRange.upperBound([info.versi], true));
      };
    });
    channel.postMessage('library');
  });
}

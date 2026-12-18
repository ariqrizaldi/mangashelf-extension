# MangaShelf

A Chrome Manifest V3 extension for tracking physical manga collections by edition and volume. It supports manual entry, owned-volume checks, missing-volume lists, and JSON backup and import. It does not provide manga chapters.

Setelah dipasang, buka rak lalu pilih **+ Tambah manga**. Katalog bawaan berisi **7.981 judul** dari [Wikidata (CC0)](https://www.wikidata.org/wiki/Wikidata:Licensing), bisa dicari offline tanpa akun atau impor. Jumlah volume dapat diisi sesuai edisi yang kamu koleksi. Sampul dan katalog Kaggle tidak disertakan. On MyAnimeList manga detail pages, the Add to MangaShelf button can prefill a local entry after you click it.

## Cara memasang / Install on Chrome

Panduan ini untuk **Chrome desktop**. Gambar di bawah adalah ilustrasi; nama tombol bisa berbeda menurut bahasa Chrome.

### 1. Unduh ZIP / Download ZIP
Di repo ini, pilih **Code → Download ZIP**, lalu ekstrak. Gunakan folder hasil ekstraksi, bukan berkas ZIP.

![Ilustrasi menu Code di GitHub dengan tombol Download ZIP disorot](docs/install/01-download.svg)

### 2. Muat ekstensi / Load unpacked
Buka `chrome://extensions`, aktifkan **Developer mode** (Mode developer), klik **Load unpacked**, lalu pilih folder yang langsung berisi `manifest.json`.

![Ilustrasi Developer mode aktif dan tombol Load unpacked di chrome://extensions](docs/install/02-load.svg)

### 3. Sematkan MangaShelf / Pin MangaShelf
Buka menu **Extensions** (ikon puzzle), klik **pin** di samping MangaShelf, lalu klik ikon MangaShelf di toolbar.

![Ilustrasi menu Extensions dengan tombol pin untuk MangaShelf](docs/install/03-pin.svg)

[Lihat panduan di situs MangaShelf](https://ariqrizaldi.github.io/mangashelf-extension/#pasang).

Use a separate installation or browser profile when testing. Export a JSON backup from your current installation before switching. Collection data is stored locally and is not automatically shared across extension IDs.

## Verify and package

Run **node --test tests/model.test.mjs**. To package the public edition with the bundled Wikidata catalog, run **python tools/package.py**. The resulting ZIP excludes tests and developer tools.

[Kebijakan privasi / Privacy policy](https://ariqrizaldi.github.io/mangashelf-privacy/)

MangaShelf is not affiliated with MyAnimeList. See NOTICE.txt for font attribution. This repository does not carry a general source-code license.

Sudah pakai versi GitHub lama? Cadangkan koleksi, perbarui berkas dari ZIP di folder ekstensi yang sama, lalu klik **Reload** di **chrome://extensions**. Buka rak dan pilih **Data & backup → Perbarui master** bila diminta. Jangan mengganti folder yang berisi katalog impor pribadi.

## Import katalog lokal (opsional)

1. Unduh [dataset asli dari Kaggle](https://www.kaggle.com/datasets/patelris/anime-and-manga-dataset-2026), sesuai ketentuan sumber.
2. Gunakan **Code → Download ZIP** di GitHub dan ekstrak MangaShelf. Jangan jalankan di clone Git: katalog hasil impor sengaja disimpan di luar Git.
3. Di PowerShell dalam folder hasil ekstraksi, jalankan dengan Python 3:

   py -3 tools/import-catalog.py "C:\path\ke\archive.zip"

   Berkas manga_dataset.csv yang sudah diekstrak juga bisa digunakan.
4. Muat folder itu di Chrome. Jika sudah dipasang dari folder yang sama, muat ulang ekstensi, buka rak, lalu pilih **Data & backup → Perbarui master** jika muncul. Cadangkan koleksi sebelum berpindah folder atau profil.

Importir berjalan offline, tidak mengunggah data, dan tidak menyalin sinopsis, rating, atau URL sampul dari snapshot. Ia membaca judul, nama penulis, jenis manga, status, volume, dan ID untuk pencarian lokal. Impor ini opsional dan mengganti katalog bawaan hanya di instalasi lokalmu. Dataset Kaggle tidak disertakan dalam paket GitHub.

Atribusi: patelris, *Anime & Manga Analytics Dataset (2026)*, dilabeli [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) di Kaggle. Data sumber: MyAnimeList melalui Jikan. MangaShelf memfilter tipe, menormalkan kolom, dan menghapus duplikat.

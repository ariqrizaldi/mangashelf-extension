# MangaShelf

A Chrome Manifest V3 extension for tracking physical manga collections by edition and volume. It supports manual entry, owned-volume checks, missing-volume lists, and JSON backup and import. It does not provide manga chapters.

This public source edition does not ship the third-party manga catalog or cover files. Manual entry and importing a compatible collection backup work without a built-in catalog. On MyAnimeList manga detail pages, the Add to MangaShelf button can prefill a local entry after you click it.

## Try it locally

1. Clone or download the repository.
2. Open chrome://extensions and enable **Developer mode**.
3. Select **Load unpacked** and choose the folder containing manifest.json.

Use a separate installation or browser profile when testing. Export a JSON backup from your current installation before switching. Collection data is stored locally and is not automatically shared across extension IDs.

## Verify and package

Run **node --test tests/model.test.mjs**. To package the catalog-free edition, run **python tools/package.py**. The resulting ZIP excludes tests and developer tools.

[Kebijakan privasi / Privacy policy](https://ariqrizaldi.github.io/mangashelf-privacy/)

MangaShelf is not affiliated with MyAnimeList. See NOTICE.txt for font attribution. This repository does not carry a general source-code license.

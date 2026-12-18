"""Transform a local Kaggle ZIP/CSV into a MangaShelf catalog. No network access."""
import argparse
import csv
import io
import json
import os
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
TYPES = {"manga", "manhwa", "manhua", "manfra", "oel", "one-shot"}
SOURCE = "Kaggle: patelris, Anime & Manga Analytics Dataset (2026); CC BY 4.0; source: MyAnimeList via Jikan. Filtered and normalized by MangaShelf."
MAX_CSV = 250_000_000


@contextmanager
def open_rows(source):
    if source.suffix.lower() == ".zip":
        with ZipFile(source) as archive:
            candidates = [i for i in archive.infolist()
                          if not i.is_dir() and i.filename.rsplit("/", 1)[-1] == "manga_dataset.csv"]
            if len(candidates) != 1 or candidates[0].file_size > MAX_CSV:
                raise ValueError("ZIP must contain exactly one manga_dataset.csv (up to 250 MB).")
            with archive.open(candidates[0]) as data, io.TextIOWrapper(data, encoding="utf-8-sig", newline="") as f:
                yield csv.DictReader(f)
    elif source.suffix.lower() == ".csv" and source.stat().st_size <= MAX_CSV:
        with source.open(encoding="utf-8-sig", newline="") as f:
            yield csv.DictReader(f)
    else:
        raise ValueError("Choose a Kaggle ZIP or CSV (up to 250 MB uncompressed).")


def integer(value):
    try:
        return max(0, int(value))
    except (ValueError, TypeError):
        return 0


def clean(row, name, length=500):
    return (row.get(name) or "").strip()[:length]


def read_catalog(source):
    unique = {}
    with open_rows(source) as rows:
        if not {"mal_id", "title", "type"}.issubset(rows.fieldnames or []):
            raise ValueError("Missing required columns: mal_id, title, type.")
        for row in rows:
            ident = integer(row.get("mal_id"))
            title = clean(row, "title")
            kind = clean(row, "type", 20).replace("_", "-")
            if ident and ident <= 2**53 - 1 and title and kind.lower() in TYPES:
                unique.setdefault(ident, dict(mal_id=ident, judul=title,
                    judul_inggris=clean(row, "title_english"), judul_jepang=clean(row, "title_japanese"),
                    author=clean(row, "authors").replace("|", ", "),
                    volumes=integer(row.get("volumes")), status_mal=clean(row, "status", 60),
                    tipe=kind, cover_url="", rank=integer(row.get("rank"))))
    if not unique:
        raise ValueError("No supported manga records were found; existing catalog was not changed.")
    return sorted(unique.values(), key=lambda m: (m["rank"] or 10**9, m["mal_id"]))


def atomic_write(path, data):
    with NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temporary = Path(f.name)
        f.write(data)
    try:
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def encode(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def install(source, root):
    if any((p / ".git").exists() for p in (root, *root.parents)):
        raise ValueError("Use an extracted Download ZIP folder, not a Git checkout. This keeps data out of Git.")
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8-sig"))
    if manifest.get("name") != "MangaShelf" or manifest.get("manifest_version") != 3:
        raise ValueError("Destination is not a MangaShelf Manifest V3 folder.")
    mp, cp = root / "meta.json", root / "master-manga.json"
    if mp.is_symlink() or cp.is_symlink():
        raise ValueError("Catalog files must not be symbolic links.")
    previous = json.loads(mp.read_bytes())
    data = read_catalog(source)
    meta = dict(versi=max(int(time.time()), int(previous["versi"]) + 1),
                tanggal=datetime.now(timezone.utc).date().isoformat(), jumlah=len(data), sumber=SOURCE)
    old_catalog = cp.read_bytes()
    atomic_write(cp, encode(dict(meta=meta, data=data)))
    try:
        atomic_write(mp, encode(meta))
    except OSError:
        atomic_write(cp, old_catalog)
        raise
    print(f"Imported {len(data)} titles. In Chrome: reload MangaShelf, open the shelf, then choose Data & backup > Perbarui master if prompted.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="Local Kaggle ZIP or manga_dataset.csv")
    parser.add_argument("--extension", type=Path, default=ROOT, help="Extracted extension folder")
    args = parser.parse_args()
    try:
        install(args.snapshot.resolve(), args.extension.resolve())
    except (OSError, ValueError, KeyError, csv.Error) as error:
        parser.exit(1, f"Import failed: {error}\n")


if __name__ == "__main__":
    main()

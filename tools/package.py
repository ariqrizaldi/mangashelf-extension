"""Only include runtime files. Keep developer tools, credentials and test data out."""
from pathlib import Path
import hashlib
import json
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf8'))
meta = json.loads((root / 'meta.json').read_text(encoding='utf8'))
master_bytes = (root / 'master-manga.json').read_bytes()
expected = (root / 'tools' / 'public-catalog.sha256').read_text(encoding='ascii').strip()
if hashlib.sha256(master_bytes).hexdigest() != expected:
    raise SystemExit('Public packaging requires the original bundled Wikidata catalog. Do not package a local import.')
master = json.loads(master_bytes)
assert master['meta'] == meta
assert meta['jumlah'] == len(master['data']) == len({m['mal_id'] for m in master['data']})
output = root / f"MangaShelf-{manifest['version']}.zip"
with ZipFile(output, 'w', compression=ZIP_DEFLATED) as archive:
    for lang in ('id', 'en'):
        messages = root / '_locales' / lang / 'messages.json'
        archive.write(messages, messages.relative_to(root))
    for name in ['manifest.json', 'index.html', 'popup.html', 'meta.json', 'master-manga.json', 'NOTICE.txt']:
        archive.write(root / name, name)
    for folder in ['src', 'assets']:
        for entry in sorted((root / folder).iterdir()):
            if entry.suffix in {'.js', '.css', '.woff2', '.png', '.txt'}:
                archive.write(entry, entry.relative_to(root))
with ZipFile(output) as archive:
    assert archive.testzip() is None
    print(output, output.stat().st_size, 'bytes,', len(archive.namelist()), 'files')

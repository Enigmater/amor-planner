"""Package the project for handoff without dependencies, runtime data or secrets."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json

root = Path(__file__).resolve().parents[1]
archive = root.parent / 'amor-handoff.zip'
excluded = {'node_modules', '.next', '.data', '.git', '.venv', '__pycache__', 'coverage', '.deploy-deps', '.qa'}
files = []
for path in sorted(root.rglob('*')):
    rel = path.relative_to(root)
    if path.name == 'amor-source.zip':
        continue
    if not path.is_file() or any(part in excluded for part in rel.parts):
        continue
    if (path.name.startswith('.env') and path.name != '.env.example') or path.suffix in {'.log', '.pyc', '.tsbuildinfo'}:
        continue
    files.append(path)
manifest = {path.relative_to(root).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest() for path in files}
with ZipFile(archive, 'w', compression=ZIP_DEFLATED) as out:
    for path in files:
        out.write(path, 'amor/' + path.relative_to(root).as_posix())
    out.writestr('amor/HANDOFF-MANIFEST.json', json.dumps(manifest, indent=2) + '\n')
with ZipFile(archive) as check:
    assert check.testzip() is None
    for path, digest in manifest.items():
        assert hashlib.sha256(check.read('amor/' + path)).hexdigest() == digest
print(json.dumps({'archive':str(archive), 'files':len(files), 'bytes':archive.stat().st_size, 'verified':True}))

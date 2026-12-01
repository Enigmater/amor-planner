from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parents[1]
with ZipFile(root / 'amor-source.zip', 'w', ZIP_DEFLATED) as archive:
    for name in ['src', 'migrations', 'tests', 'prototype', 'docs', 'scripts', 'public']:
        for path in (root / name).rglob('*'):
            if path.is_file() and '__pycache__' not in path.parts: archive.write(path, path.relative_to(root))
    for name in ['package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'README.md', '.gitignore', '.env.example', 'compose.yaml', 'requirements-deploy.txt']:
        if (root / name).is_file(): archive.write(root / name, name)
print('Source archive ready')

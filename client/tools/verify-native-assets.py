"""Verify every bundled art/audio/config file against the original, including LFS pointers."""
import argparse
import hashlib
import json
import zipfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--windows', required=True)
parser.add_argument('--apk', required=True)
args = parser.parse_args()
originals = [path for directory in ['public/assets', 'public/config'] for path in Path(directory).rglob('*') if path.is_file() and path.suffix.lower() in {'.png', '.jpg', '.jpeg', '.webp', '.svg', '.ogg', '.mp3', '.wav', '.json', '.woff', '.woff2'}]
with zipfile.ZipFile(args.apk) as apk:
    names = {}
    for info in apk.infolist():
        decoded = info.filename
        if not info.flag_bits & 0x800:
            try: decoded = decoded.encode('cp437').decode('utf-8')
            except UnicodeError: pass
        names[decoded] = info.filename
    for source in originals:
        raw = source.read_bytes()
        if raw.startswith(b'version https://git-lfs.github.com/spec/v1'):
            raise ValueError(f'LFS pointer found instead of resource: {source}')
        relative = source.relative_to('public').as_posix()
        expected = hashlib.sha256(raw).digest()
        if hashlib.sha256((Path(args.windows) / relative).read_bytes()).digest() != expected:
            raise ValueError(f'Windows resource differs: {relative}')
        if hashlib.sha256(apk.read(names['assets/public/' + relative])).digest() != expected:
            raise ValueError(f'Android resource differs: {relative}')
    if any(name.endswith('.map') or name.endswith('/test.html') for name in apk.namelist()):
        raise ValueError('APK contains development output')
print(json.dumps({'schemaVersion': 1, 'verifiedBundledFiles': len(originals), 'bundledBytes': sum(p.stat().st_size for p in originals), 'windowsAndAndroidMatchOriginals': True}))

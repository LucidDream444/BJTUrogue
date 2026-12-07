"""Assemble a complete release locally; never publishes or updates the server."""
import hashlib
import json
import shutil
import zipfile
from pathlib import Path

config = json.loads(Path('distribution.json').read_text(encoding='utf-8'))
version = config['appVersion']
metadata = json.loads(Path('native/android/app/build/outputs/apk/release/output-metadata.json').read_text())
if metadata['applicationId'] != config['appId'] or any(item['versionName'] != version or item['versionCode'] != config['androidVersionCode'] for item in metadata['elements']):
    raise ValueError('Android package/versionCode/appVersion does not match release')
directory = Path('packages/release') / ('v' + version)
directory.mkdir(parents=True, exist_ok=True)
name = f'BJTUrogue-{version}-windows-x64'
windows = Path('packages/BJTUrogue-win32-x64')
with zipfile.ZipFile(directory / (name + '.zip'), 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for file in windows.rglob('*'):
        if file.is_file():
            archive.write(file, Path(name) / file.relative_to(windows))
apk = directory / f'BJTUrogue-{version}-android.apk'
shutil.copyfile('native/android/app/build/outputs/apk/release/app-release.apk', apk)
checksums = {}
for artifact in directory.iterdir():
    if artifact.suffix in {'.zip', '.apk'}:
        checksums[artifact.name] = hashlib.sha256(artifact.read_bytes()).hexdigest()
(directory / 'SHA256SUMS.txt').write_text(''.join(f'{digest}  {filename}\n' for filename, digest in sorted(checksums.items())), encoding='utf-8')
repo = config['githubRepository']
manifest = {'schema_version': 1, 'server_version': '1.1.0', 'supported_api_versions': [config['apiVersion']], 'platforms': {}}
for platform, filename in [('windows-x64', name + '.zip'), ('android', apk.name)]:
    manifest['platforms'][platform] = {'latest_client_version': version, 'min_supported_client_version': config.get('minSupportedClientVersion', version),
        'release_url': f'https://github.com/{repo}/releases/tag/v{version}',
        'asset_url': f'https://github.com/{repo}/releases/download/v{version}/{filename}', 'sha256': checksums[filename]}
(directory / 'client-release.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print('Prepared complete release artifacts:', directory)

"""Generate the download manifest only after both release packages exist."""
import argparse
import hashlib
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--directory', type=Path, required=True)
parser.add_argument('--version', required=True)
args = parser.parse_args()
config = json.loads((Path(__file__).resolve().parents[1] / 'distribution.json').read_text(encoding='utf-8'))
if args.version != config['appVersion']:
    raise SystemExit('Release version does not match distribution.json')
checksums = {}
manifest = {'schema_version': 1, 'server_version': '1.1.0', 'supported_api_versions': [config['apiVersion']], 'platforms': {}}
for platform, extension in [('windows-x64', 'zip'), ('android', 'apk')]:
    name = f'BJTUrogue-{args.version}-{platform}.{extension}'
    file = args.directory / name
    with file.open('rb') as source:
        if source.read(4) != b'PK\x03\x04':
            raise SystemExit('Not a complete ZIP/APK package: ' + name)
    digest = hashlib.sha256(file.read_bytes()).hexdigest()
    checksums[name] = digest
    manifest['platforms'][platform] = {
        'latest_client_version': args.version, 'min_supported_client_version': config.get('minSupportedClientVersion', args.version),
        'release_url': f'https://github.com/{config["githubRepository"]}/releases/tag/v{args.version}',
        'asset_url': f'https://github.com/{config["githubRepository"]}/releases/download/v{args.version}/{name}',
        'sha256': digest,
    }
(args.directory / 'SHA256SUMS.txt').write_text(''.join(f'{digest}  {name}\n' for name, digest in sorted(checksums.items())), encoding='utf-8')
(args.directory / 'client-release.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
print('Generated complete two-platform release manifest')

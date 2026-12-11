"""Publish only a complete artifact set, then verify anonymous download metadata.

Uses the existing Git credential manager; credentials are never printed or written.
The manifest is never deployed by this script.
"""
import json
import os
import subprocess
import argparse
from pathlib import Path
import requests

config = json.loads(Path('distribution.json').read_text(encoding='utf-8'))
parser = argparse.ArgumentParser()
parser.add_argument('--publish', action='store_true', help='Publish after device and migration acceptance; default leaves a draft')
parser.add_argument('--prerelease', action='store_true', help='Mark an explicitly published test-server build as a prerelease')
args = parser.parse_args()
version = config['appVersion']
folder = Path('packages/release') / ('v' + version)
filenames = [f'BJTUrogue-{version}-windows-x64.zip', f'BJTUrogue-{version}-android.apk', 'SHA256SUMS.txt', 'client-release.json']
for name in filenames:
    if not (folder / name).is_file(): raise SystemExit('Missing release artifact: ' + name)
result = subprocess.run(['git', 'credential', 'fill'], input='protocol=https\nhost=github.com\n\n', text=True, capture_output=True,
                        env={**os.environ, 'GCM_INTERACTIVE': 'Never', 'GIT_TERMINAL_PROMPT': '0'}, timeout=15, check=True)
credentials = dict(line.split('=', 1) for line in result.stdout.splitlines() if '=' in line)
session = requests.Session()
session.headers.update({'Authorization': 'Bearer ' + credentials['password'], 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'})
root = 'https://api.github.com/repos/' + config['githubRepository']
lookup = session.get(root + '/releases/tags/v' + version, timeout=30)
if lookup.status_code == 200:
    release = lookup.json()
    if not release['draft']: raise SystemExit('Version already published; use a new version, do not replace an existing release')
else:
    lookup.raise_for_status() if lookup.status_code != 404 else None
    # GitHub's tag endpoint can omit drafts until the tag itself exists.
    listing = session.get(root + '/releases', params={'per_page': 100}, timeout=30)
    listing.raise_for_status()
    drafts = [item for item in listing.json() if item['draft'] and item['tag_name'] == 'v' + version]
    if drafts:
        release = max(drafts, key=lambda item: len(item['assets']))
    else:
        notes = Path('../docs/native-release-notes.md').read_text(encoding='utf-8')
        response = session.post(root + '/releases', json={'tag_name': 'v' + version, 'name': '课后勇者 v' + version,
                                                       'body': notes, 'draft': True, 'prerelease': False}, timeout=30)
        response.raise_for_status(); release = response.json()
assets = {asset['name']: asset for asset in session.get(root + f'/releases/{release["id"]}/assets', timeout=30).json()}
for name in filenames:
    file = folder / name
    if name in assets:
        if assets[name]['size'] != file.stat().st_size: raise SystemExit('Draft contains mismatched artifact: ' + name)
        continue
    upload = release['upload_url'].split('{')[0]
    with file.open('rb') as data:
        response = session.post(upload, params={'name': name}, data=data, headers={'Content-Type': 'application/octet-stream'}, timeout=(30, 600))
    response.raise_for_status()
    print('Uploaded', name, file.stat().st_size, flush=True)
response = session.get(root + f'/releases/{release["id"]}/assets', timeout=30); response.raise_for_status()
if set(filenames) - {asset['name'] for asset in response.json()}: raise SystemExit('Release incomplete; draft retained')
import hashlib
for asset in response.json():
    if asset['name'] not in filenames: continue
    expected = 'sha256:' + hashlib.sha256((folder / asset['name']).read_bytes()).hexdigest()
    if asset.get('digest') != expected:
        raise SystemExit('Uploaded checksum mismatch or unavailable: ' + asset['name'])
if not args.publish:
    print('Complete release draft prepared:', release['html_url'])
    raise SystemExit(0)
notes = Path('../docs/native-release-notes.md').read_text(encoding='utf-8')
response = session.patch(root + f'/releases/{release["id"]}', json={'draft': False, 'prerelease': args.prerelease, 'body': notes}, timeout=30)
response.raise_for_status()
public = requests.get(root + '/releases/tags/v' + version, timeout=30); public.raise_for_status()
if public.json()['draft']: raise SystemExit('Release remains a draft')
for asset in public.json()['assets']:
    if asset['name'] not in filenames: continue
    with requests.get(asset['url'] + '?download=1', headers={'Range': 'bytes=0-31', 'Accept': 'application/octet-stream'}, stream=True, timeout=45) as download:
        download.raise_for_status()
        if not next(download.iter_content(32), b''): raise SystemExit('Empty anonymous download: ' + asset['name'])
print('Published public release:', public.json()['html_url'])

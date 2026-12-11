import json
import re
from pathlib import Path
from urllib.parse import urlparse
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured


def version(value):
    if not isinstance(value, str) or not re.fullmatch(r'(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)', value):
        raise ValueError('Release version must be stable semver')
    return tuple(map(int, value.split('.')))


def trusted_release(value):
    url = urlparse(value)
    return (url.scheme == 'https' and url.netloc == 'github.com' and not url.query and not url.fragment
            and url.path.startswith('/' + settings.CLIENT_DOWNLOAD_REPOSITORY + '/releases/') and '%' not in url.path)


def load_manifest():
    if not settings.CLIENT_RELEASE_MANIFEST:
        return {'schema_version': 1, 'server_version': settings.CLIENT_SERVER_VERSION, 'supported_api_versions': ['1'], 'platforms': {}}
    try:
        data = json.loads(Path(settings.CLIENT_RELEASE_MANIFEST).read_text(encoding='utf-8'))
        if data['schema_version'] != 1 or not isinstance(data['supported_api_versions'], list):
            raise ValueError('Invalid release manifest')
        if set(data['platforms']) != {'windows-x64', 'android'}:
            raise ValueError('Both platforms required')
        for platform in data['platforms'].values():
            if version(platform['min_supported_client_version']) > version(platform['latest_client_version']):
                raise ValueError('Minimum exceeds latest')
            if not trusted_release(platform['release_url']) or not trusted_release(platform['asset_url']):
                raise ValueError('Untrusted release URL')
            if not re.fullmatch('[a-f0-9]{64}', platform['sha256']):
                raise ValueError('Missing checksum')
        return data
    except (KeyError, ValueError, OSError, TypeError) as error:
        raise ImproperlyConfigured('Invalid CLIENT_RELEASE_MANIFEST; retain previous known-good manifest') from error

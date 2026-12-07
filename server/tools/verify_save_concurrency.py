"""Exercise real SQLite concurrent first-create against a disposable file database."""
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
with tempfile.TemporaryDirectory(prefix='bjtu-concurrency-') as directory:
    os.environ['DJANGO_SETTINGS_MODULE'] = 'config.settings'
    os.environ['DJANGO_SQLITE_PATH'] = str(Path(directory) / 'isolated.sqlite3')
    os.environ.pop('POSTGRES_DB', None)
    import django
    django.setup()
    from django.core.management import call_command
    from django.db import connections, close_old_connections
    from django.contrib.auth import get_user_model
    from apps.cloudsave.services import CloudSaveService, SaveConflictError
    from apps.cloudsave.models import CloudSave
    from apps.cloudsave.tests import profile
    call_command('migrate', verbosity=0, interactive=False)
    user = get_user_model().objects.create_user('isolated-user', password='test-only')
    def upload(coins):
        close_old_connections()
        try:
            CloudSaveService.upload(user, profile=profile(coins=coins), base_revision=0)
            return 'saved'
        except SaveConflictError:
            return 'conflict'
        finally:
            connections.close_all()
    with ThreadPoolExecutor(2) as executor:
        results = list(executor.map(upload, [123, 456]))
    assert sorted(results) == ['conflict', 'saved'], results
    assert CloudSave.objects.count() == 1
    assert CloudSave.objects.get().payload['currency']['coins'] in [123, 456]
    connections.close_all()
    print('Concurrent first save: one saved, one conflict; isolated database only')

import sqlite3
from contextlib import closing
import tempfile
import unittest
from pathlib import Path

from protect_sqlite import backup, inspect


class DatabaseProtectionTests(unittest.TestCase):
    def test_backup_restores_all_fields_without_exposing_or_mutating_source(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "live.sqlite3"
            with closing(sqlite3.connect(source)) as connection:
                connection.execute("CREATE TABLE auth_user (id INTEGER, username TEXT, password TEXT, is_staff INTEGER)")
                connection.execute("INSERT INTO auth_user VALUES (7, 'old-account', 'existing-password-hash', 1)")
                connection.commit()
            before = source.read_bytes()
            report = backup(source, Path(directory) / "backup.sqlite3")
            self.assertEqual(source.read_bytes(), before)
            self.assertTrue(report["isolatedRestoreVerified"])
            self.assertEqual(report["tables"], inspect(source)["tables"])
            self.assertEqual(report["tables"]["auth_user"]["count"], 1)
            self.assertNotIn("existing-password-hash", str(report))
            self.assertNotIn("old-account", str(report))
            with self.assertRaises(FileExistsError):
                backup(source, Path(directory) / "backup.sqlite3")
            with self.assertRaises(ValueError):
                backup(source, source)


if __name__ == "__main__":
    unittest.main()

"""Read-only source access, consistent SQLite backup and isolated restore verification.

No command restores over a live database. Reports contain counts and fingerprints,
never account names, password hashes, tokens or database rows.
"""
import argparse
from contextlib import closing
import base64
import hashlib
import json
import sqlite3
import tempfile
from pathlib import Path


def open_readonly(path):
    path = Path(path).resolve(strict=True)
    return sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)


def fingerprint(connection):
    def encode(value):
        if isinstance(value, bytes):
            return {"bytes": base64.b64encode(value).decode("ascii")}
        return value

    tables = {}
    for (name,) in connection.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall():
        quoted = '"' + name.replace('"', '""') + '"'
        rows = sorted(
            hashlib.sha256(json.dumps(
                [encode(value) for value in row], ensure_ascii=False,
                separators=(",", ":"), allow_nan=False,
            ).encode("utf-8")).hexdigest()
            for row in connection.execute("SELECT * FROM " + quoted)
        )
        tables[name] = {"count": len(rows), "sha256": hashlib.sha256(
            "\n".join(rows).encode("ascii")
        ).hexdigest()}
    return tables


def inspect(path):
    with closing(open_readonly(path)) as connection:
        connection.execute("BEGIN")
        if connection.execute("PRAGMA integrity_check").fetchone() != ("ok",):
            raise ValueError("Database integrity check failed")
        tables = fingerprint(connection)
        connection.rollback()
    return {"schemaVersion": 1, "engine": "sqlite3", "path": str(Path(path).resolve()), "tables": tables}


def backup(source, destination):
    source = Path(source).resolve(strict=True)
    destination = Path(destination).resolve()
    if source == destination:
        raise ValueError("Backup destination must differ from source")
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive creation: never replace an existing database, backup or report.
    with destination.open("xb"):
        pass
    with closing(open_readonly(source)) as original, closing(sqlite3.connect(destination)) as snapshot:
        original.backup(snapshot)
    expected = inspect(destination)["tables"]
    # Restore into an isolated new database and compare every table, field and row.
    with tempfile.TemporaryDirectory(prefix="bjtu-restore-check-") as directory:
        restored = Path(directory) / "restored.sqlite3"
        with closing(open_readonly(destination)) as saved, closing(sqlite3.connect(restored)) as target:
            saved.backup(target)
        if inspect(restored)["tables"] != expected:
            raise ValueError("Restored data does not match backup")
    report = {"schemaVersion": 1, "engine": "sqlite3", "source": str(source),
              "backup": str(destination), "isolatedRestoreVerified": True, "tables": expected}
    with destination.with_suffix(destination.suffix + ".manifest.json").open("x", encoding="utf-8") as output:
        json.dump(report, output, ensure_ascii=False, indent=2)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("operation", choices=["inspect", "backup"])
    parser.add_argument("--source", required=True)
    parser.add_argument("--destination")
    args = parser.parse_args()
    if args.operation == "backup" and not args.destination:
        parser.error("backup requires --destination (a new file)")
    result = backup(args.source, args.destination) if args.operation == "backup" else inspect(args.source)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

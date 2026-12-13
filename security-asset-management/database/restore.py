"""Restore a trusted SQL backup into an explicitly selected, existing schema.

Run: python database/restore.py BACKUP.sql --database SCHEMA --confirm-restore
Restore replaces tables present in the dump. Stop application writes first and
retain a separate backup of the target before restoring.
"""
import argparse
from pathlib import Path
import subprocess
import sys

from backup import (DatabaseToolError, NO_WINDOW, add_connection_arguments,
                    command_failure, mysql_command)


def restore_database(arguments):
    if not arguments.confirm_restore:
        raise DatabaseToolError("Restore requires --confirm-restore.")
    source = arguments.backup_file.resolve()
    if not source.is_file() or source.stat().st_size == 0:
        raise DatabaseToolError("Backup must be an existing, non-empty SQL file.")
    with source.open("rb") as data:
        result = subprocess.run(
            mysql_command(arguments, restore=True), stdin=data,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=arguments.timeout, creationflags=NO_WINDOW,
        )
    if result.returncode:
        raise command_failure("Restore", result)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup_file", type=Path)
    add_connection_arguments(parser, database_required=True)
    parser.add_argument("--confirm-restore", action="store_true",
                        help="Required acknowledgement that tables in the selected schema will be replaced.")
    arguments = parser.parse_args(argv)
    if not arguments.confirm_restore:
        parser.error("--confirm-restore is required; restore replaces tables in the selected schema.")
    try:
        restore_database(arguments)
    except (OSError, subprocess.SubprocessError, DatabaseToolError) as error:
        print("Restore error: " + str(error), file=sys.stderr)
        return 1
    print("Restored backup into database: " + arguments.database)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Back up the Compose MySQL service without exposing its password on the host.

Run: python database/backup.py --help
The output is raw UTF-8 SQL bytes; existing backup files are never overwritten.
"""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import re
import subprocess
import sys
import uuid

PROJECT = Path(__file__).resolve().parents[1]
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class DatabaseToolError(RuntimeError):
    pass


def database_name(value):
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", value):
        raise argparse.ArgumentTypeError("Database must start with a letter/underscore and contain only letters, digits and underscores.")
    return value


def positive_seconds(value):
    try:
        result = int(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError("Timeout must be a positive integer.") from error
    if result <= 0:
        raise argparse.ArgumentTypeError("Timeout must be a positive integer.")
    return result


def add_connection_arguments(parser, database_required=False):
    parser.add_argument("--compose-file", action="append", type=Path,
                        help="Compose file; repeat for overrides. Defaults to the project docker-compose.yml.")
    parser.add_argument("--env-file", type=Path, help="Compose interpolation environment file.")
    parser.add_argument("--project-name", help="Compose project to target (useful for isolated verification).")
    parser.add_argument("--service", default="mysql", help="Compose MySQL service name (default: mysql).")
    parser.add_argument("--database", type=database_name, required=database_required,
                        help="Target schema. Backup defaults to MYSQL_DATABASE inside the container.")
    parser.add_argument("--timeout", type=positive_seconds, default=600,
                        help="Maximum command duration in seconds (default: 600).")


def compose_command(arguments):
    command = ["docker", "compose"]
    for compose_file in arguments.compose_file or [PROJECT / "docker-compose.yml"]:
        command.extend(["--file", str(compose_file.resolve())])
    if arguments.env_file:
        command.extend(["--env-file", str(arguments.env_file.resolve())])
    if arguments.project_name:
        command.extend(["--project-name", arguments.project_name])
    return command


def mysql_command(arguments, restore=False):
    # Only the container shell expands credentials. Neither password values nor
    # host .env contents are read, printed or included in the Docker argument list.
    script = '''set -eu
: "${MYSQL_ROOT_PASSWORD:?MYSQL_ROOT_PASSWORD is not set}"
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
database="${1:-${MYSQL_DATABASE:-}}"
case "$database" in
    ""|*[!a-zA-Z0-9_]*|[0-9]*) printf '%s\\n' 'Invalid or missing database name.' >&2; exit 2 ;;
esac
'''
    if restore:
        script += '''exec mysql --user=root --default-character-set=utf8mb4 --binary-mode=1 --local-infile=0 --database="$database"
'''
    else:
        script += '''exec mysqldump --user=root --default-character-set=utf8mb4 --single-transaction --quick --routines --events --triggers --hex-blob --no-tablespaces --set-gtid-purged=OFF -- "$database"
'''
    return compose_command(arguments) + [
        "exec", "-T", arguments.service, "sh", "-c", script,
        "database-tool", arguments.database or "",
    ]


def command_failure(action, result):
    # Compose diagnostics can echo configuration values. Report only a safe
    # summary instead of forwarding arbitrary stderr or SQL content to the user.
    details = result.stderr.decode("utf-8", errors="replace").lower()
    if "access denied" in details:
        hint = "MySQL authentication was rejected."
    elif "unknown database" in details:
        hint = "The selected database does not exist."
    elif "mysql_root_password is not set" in details:
        hint = "MYSQL_ROOT_PASSWORD is not set inside the container."
    elif "invalid or missing database name" in details:
        hint = "The configured database name is invalid or missing."
    else:
        hint = "Check the selected Compose project, MySQL service and database."
    return DatabaseToolError(f"{action} failed (exit {result.returncode}). {hint}")


def backup_database(arguments):
    if arguments.output:
        destination = arguments.output.resolve()
    else:
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        destination = PROJECT / "database" / "backups" / f"backup-{timestamp}-{uuid.uuid4().hex[:8]}.sql"
    destination.parent.mkdir(parents=True, exist_ok=True)
    created = False
    try:
        # Exclusive binary mode both preserves UTF-8 bytes and refuses to replace
        # a previous backup, including when another process creates the same path.
        with destination.open("xb") as output:
            created = True
            result = subprocess.run(
                mysql_command(arguments), stdout=output, stderr=subprocess.PIPE,
                timeout=arguments.timeout, creationflags=NO_WINDOW,
            )
        if result.returncode:
            raise command_failure("Backup", result)
        if destination.stat().st_size == 0:
            raise DatabaseToolError("Backup failed: mysqldump produced an empty file.")
        return destination
    except BaseException:
        if created:
            destination.unlink(missing_ok=True)
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    add_connection_arguments(parser)
    parser.add_argument("--output", type=Path, help="New backup file; defaults to database/backups/backup-UTC-unique.sql.")
    arguments = parser.parse_args(argv)
    try:
        destination = backup_database(arguments)
    except (OSError, subprocess.SubprocessError, DatabaseToolError) as error:
        print("Backup error: " + str(error), file=sys.stderr)
        return 1
    print("Backup saved: " + str(destination))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

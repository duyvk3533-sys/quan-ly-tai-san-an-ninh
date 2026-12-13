"""Failure and file-safety checks for the backup CLI, without a Docker daemon.

Run: python -m unittest discover -s database/tests -p test_backup.py -v
Full dump/restore fidelity is checked separately by scripts/verify_fullstack.py.
"""
import argparse
from contextlib import redirect_stderr
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import backup
import restore


class BackupSafetyTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="security-backup-unit-")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.arguments = argparse.Namespace(
            compose_file=[self.root / "compose.yml", self.root / "override.yml"],
            env_file=self.root / "test.env", project_name="isolated-backup-unit",
            service="mysql", database="security_asset_db", timeout=30,
            output=self.root / "snapshot.sql", confirm_restore=True,
            backup_file=self.root / "source.sql",
        )
        self.sql_bytes = "-- MySQL dump\nINSERT INTO assets VALUES ('Máy chủ – Truyền tin');\n".encode("utf-8")

    def dump_result(self, command, **options):
        options["stdout"].write(self.sql_bytes)
        return subprocess.CompletedProcess(command, 0, stderr=b"")

    def test_dump_preserves_utf8_bytes_and_consistent_options(self):
        with patch("backup.subprocess.run", side_effect=self.dump_result) as execute:
            path = backup.backup_database(self.arguments)
        self.assertEqual(path.read_bytes(), self.sql_bytes)
        command = execute.call_args.args[0]
        script = command[command.index("-c") + 1]
        for option in ("--single-transaction", "--routines", "--events", "--triggers",
                       "--no-tablespaces", "--set-gtid-purged=OFF", "--hex-blob"):
            self.assertIn(option, script)
        self.assertNotIn("--databases", script)
        self.assertNotIn("--all-databases", script)
        self.assertIn('export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"', script)
        self.assertEqual(command[-1], "security_asset_db")
        self.assertEqual(execute.call_args.kwargs["timeout"], 30)

    def test_compose_files_environment_and_project_are_explicit(self):
        command = backup.compose_command(self.arguments)
        self.assertEqual(command, [
            "docker", "compose", "--file", str((self.root / "compose.yml").resolve()),
            "--file", str((self.root / "override.yml").resolve()),
            "--env-file", str((self.root / "test.env").resolve()),
            "--project-name", "isolated-backup-unit",
        ])

    def test_default_database_is_resolved_only_inside_container(self):
        self.arguments.database = None
        command = backup.mysql_command(self.arguments)
        self.assertEqual(command[-1], "")
        self.assertIn('${1:-${MYSQL_DATABASE:-}}', command[command.index("-c") + 1])

    def test_previous_backup_is_never_overwritten(self):
        self.arguments.output.write_bytes(b"keep previous backup")
        with patch("backup.subprocess.run") as execute:
            with self.assertRaises(FileExistsError):
                backup.backup_database(self.arguments)
        execute.assert_not_called()
        self.assertEqual(self.arguments.output.read_bytes(), b"keep previous backup")

    def test_nonzero_exit_removes_partial_dump(self):
        def failed(command, **options):
            options["stdout"].write(b"partial SQL")
            return subprocess.CompletedProcess(command, 2, stderr=b"Connection failed")
        with patch("backup.subprocess.run", side_effect=failed):
            with self.assertRaisesRegex(backup.DatabaseToolError, "exit 2"):
                backup.backup_database(self.arguments)
        self.assertFalse(self.arguments.output.exists())

    def test_empty_successful_dump_is_rejected_and_removed(self):
        with patch("backup.subprocess.run", return_value=subprocess.CompletedProcess([], 0, stderr=b"")):
            with self.assertRaisesRegex(backup.DatabaseToolError, "empty file"):
                backup.backup_database(self.arguments)
        self.assertFalse(self.arguments.output.exists())

    def test_timeout_removes_partial_dump(self):
        with patch("backup.subprocess.run", side_effect=subprocess.TimeoutExpired("mysqldump", 30)):
            with self.assertRaises(subprocess.TimeoutExpired):
                backup.backup_database(self.arguments)
        self.assertFalse(self.arguments.output.exists())

    def test_interruption_removes_partial_dump(self):
        with patch("backup.subprocess.run", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                backup.backup_database(self.arguments)
        self.assertFalse(self.arguments.output.exists())

    def test_default_backup_paths_are_unique(self):
        self.arguments.output = None
        with patch("backup.PROJECT", self.root), patch("backup.subprocess.run", side_effect=self.dump_result):
            first = backup.backup_database(self.arguments)
            second = backup.backup_database(self.arguments)
        self.assertNotEqual(first, second)
        self.assertEqual(first.parent, self.root / "database" / "backups")
        self.assertEqual(first.read_bytes(), second.read_bytes())

    def test_restore_requires_confirmation_before_docker_is_called(self):
        with patch("restore.subprocess.run") as execute, redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as error:
                restore.main([str(self.arguments.backup_file), "--database", "security_asset_db"])
        self.assertEqual(error.exception.code, 2)
        execute.assert_not_called()

    def test_restore_requires_explicit_valid_database(self):
        for options in ([], ["--database", "wrong; DROP DATABASE x"], ["--database", "0bad"]):
            with self.subTest(options=options), patch("restore.subprocess.run") as execute, redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit) as error:
                    restore.main([str(self.arguments.backup_file), "--confirm-restore", *options])
                self.assertEqual(error.exception.code, 2)
                execute.assert_not_called()

    def test_restore_rejects_missing_and_empty_files(self):
        for empty in (False, True):
            if empty:
                self.arguments.backup_file.write_bytes(b"")
            with self.subTest(empty=empty), patch("restore.subprocess.run") as execute:
                with self.assertRaisesRegex(backup.DatabaseToolError, "non-empty"):
                    restore.restore_database(self.arguments)
                execute.assert_not_called()

    def test_restore_streams_original_bytes_into_selected_schema(self):
        self.arguments.backup_file.write_bytes(self.sql_bytes)
        self.arguments.database = "security_restore_check"
        received = []
        def restored(command, **options):
            received.append(options["stdin"].read())
            return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")
        with patch("restore.subprocess.run", side_effect=restored) as execute:
            restore.restore_database(self.arguments)
        self.assertEqual(received, [self.sql_bytes])
        command = execute.call_args.args[0]
        self.assertEqual(command[-1], "security_restore_check")
        script = command[command.index("-c") + 1]
        self.assertIn('--database="$database"', script)
        self.assertIn('--binary-mode=1', script)
        self.assertIn('--local-infile=0', script)
        self.assertEqual(self.arguments.backup_file.read_bytes(), self.sql_bytes)

    def test_restore_failure_is_reported_and_source_is_preserved(self):
        self.arguments.backup_file.write_bytes(self.sql_bytes)
        with patch("restore.subprocess.run", return_value=subprocess.CompletedProcess([], 1, stderr=b"Unknown database")):
            with self.assertRaisesRegex(backup.DatabaseToolError, "exit 1"):
                restore.restore_database(self.arguments)
        self.assertEqual(self.arguments.backup_file.read_bytes(), self.sql_bytes)

    def test_failure_diagnostics_do_not_echo_configuration_or_sql_secrets(self):
        result = subprocess.CompletedProcess([], 1, stderr=b"bad configuration: SECRET_PASSWORD; secret SQL row")
        message = str(backup.command_failure("Backup", result))
        self.assertIn("exit 1", message)
        self.assertNotIn("SECRET_PASSWORD", message)
        self.assertNotIn("secret SQL row", message)

    def test_invalid_timeout_is_rejected_before_docker(self):
        for value in ("0", "-1", "abc"):
            with self.subTest(value=value), patch("backup.subprocess.run") as execute, redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    backup.main(["--timeout", value])
                execute.assert_not_called()


if __name__ == "__main__":
    unittest.main()

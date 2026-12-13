"""Build and verify Docker Compose fullstack in an isolated, disposable project.

Run: python scripts/verify_fullstack.py [--skip-build]
Uses Docker only; never starts or changes the normal development Compose project.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import uuid

ROOT = Path(__file__).resolve().parents[1]
COMPOSE = ROOT / "docker-compose.yml"
ARTIFACTS = ROOT / "test-results" / "fullstack"
TABLES = ("users", "categories", "assets", "maintenances")
CATEGORY_CODES = {"CAM", "ACC", "SEN", "NET", "SEC", "REC", "UPS", "FIRE", "SRV", "COM", "SPC"}
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


class FullstackCheck:
    def __init__(self, directory, skip_build):
        self.directory = Path(directory)
        self.skip_build = skip_build
        self.project = "security-fullstack-check-" + uuid.uuid4().hex[:12]
        self.password = secrets.token_hex(24)
        self.env_file = self.directory / "compose.env"
        self.override = self.directory / "compose.check.json"
        self.count = 0
        self.started = False
        self.checks = []
        ports = set()
        while len(ports) < 3:
            ports.add(free_port())
        mysql_port, backend_port, frontend_port = sorted(ports)
        self.frontend = "http://127.0.0.1:" + str(frontend_port)
        self.backend = "http://127.0.0.1:" + str(backend_port)
        self.variables = {
            "MYSQL_ROOT_PASSWORD": self.password,
            "MYSQL_DATABASE": "security_asset_db",
            "MYSQL_PORT": "127.0.0.1:" + str(mysql_port),
            "BACKEND_PORT": "127.0.0.1:" + str(backend_port),
            "FRONTEND_PORT": "127.0.0.1:" + str(frontend_port),
            "MYSQL_CONTAINER_NAME": self.project + "-mysql",
            "BACKEND_CONTAINER_NAME": self.project + "-backend",
            "FRONTEND_CONTAINER_NAME": self.project + "-frontend",
            "PHPMYADMIN_CONTAINER_NAME": self.project + "-phpmyadmin",
            "CORS_ALLOWED_ORIGINS": self.frontend,
            "TZ": "UTC",
        }
        # Explicit env-file and a clean project environment prevent reading user .env values.
        prefixes = ("COMPOSE_", "MYSQL_", "BACKEND_", "FRONTEND_", "PHPMYADMIN_", "DB_", "CORS_", "VITE_", "SPRING_")
        self.environment = {key: value for key, value in os.environ.items()
                            if not key.startswith(prefixes) and key not in ("API_PROXY_TARGET", "TZ")}
        self.env_file.write_text("".join(key + "=" + value + "\n" for key, value in self.variables.items()), encoding="utf-8")
        # Stable check-only tags let --skip-build reuse the previous verified build.
        self.override.write_text(json.dumps({"services": {
            "backend": {"image": "security-asset-check-backend:local"},
            "frontend": {"image": "security-asset-check-frontend:local"},
        }}), encoding="utf-8")

    def redact(self, text):
        return text.replace(self.password, "<test-password>")

    def run(self, arguments, source=None, timeout=180, allow_failure=False):
        result = subprocess.run(arguments, input=source, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                cwd=ROOT, env=self.environment, timeout=timeout, creationflags=NO_WINDOW)
        if result.returncode and not allow_failure:
            output = (result.stdout + result.stderr).decode("utf-8", errors="replace")
            raise RuntimeError(self.redact(output[-12000:]))
        return result

    def compose(self, *arguments, source=None, timeout=180, allow_failure=False):
        return self.run(["docker", "compose", "--env-file", str(self.env_file),
                         "--project-name", self.project, "--file", str(COMPOSE), "--file", str(self.override),
                         "--profile", "fullstack", *arguments], source, timeout, allow_failure)

    def check(self, label, condition=True):
        if not condition:
            raise AssertionError(label)
        self.count += 1
        self.checks.append(label)
        print("PASS " + label, flush=True)

    def mysql(self, sql, database="security_asset_db"):
        arguments = ["exec", "-T", "mysql", "sh", "-c",
                     'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot --default-character-set=utf8mb4 --batch --raw --skip-column-names "$@"',
                     "mysql-check"]
        if database:
            arguments.append(database)
        result = self.compose(*arguments, source=sql.encode("utf-8"))
        return result.stdout.decode("utf-8").strip()

    def request(self, method, path, body=None, origin=None, headers=None):
        sent_headers = {"Accept": "application/json", **(headers or {})}
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            sent_headers["Content-Type"] = "application/json"
        request = Request((origin or self.frontend) + path, data=data, method=method, headers=sent_headers)
        try:
            response = urlopen(request, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read()
            return response.code, raw, response.headers

    def expect(self, label, method, path, body=None, status=200, origin=None, headers=None):
        actual, raw, response_headers = self.request(method, path, body, origin, headers)
        if actual != status:
            raise AssertionError(f"{label}: expected {status}, got {actual}; " + raw[:500].decode("utf-8", errors="replace"))
        self.check(label)
        content = json.loads(raw) if raw.strip() else None
        return content, response_headers

    def read(self, path):
        status, raw, _ = self.request("GET", path)
        if status != 200:
            raise AssertionError(f"GET {path} returned {status}")
        return json.loads(raw)

    def ready(self):
        deadline = time.monotonic() + 180
        while True:
            try:
                backend = self.request("GET", "/api/categories", origin=self.backend)
                frontend = self.request("GET", "/api/categories")
                if backend[0] == frontend[0] == 200:
                    return
            except (URLError, TimeoutError, ConnectionError, OSError):
                pass
            if time.monotonic() > deadline:
                raise RuntimeError("Docker fullstack did not become ready within 180 seconds.")
            time.sleep(1)

    def start(self):
        config = json.loads(self.compose("config", "--format", "json").stdout)
        for service in ("mysql", "backend", "frontend"):
            settings = config["services"][service]
            if settings.get("container_name") != self.project + "-" + service:
                raise RuntimeError("Compose container name is not isolated: " + service)
            if any(port.get("host_ip") != "127.0.0.1" for port in settings.get("ports", [])):
                raise RuntimeError("Check ports must bind only to loopback: " + service)
        volume = config["volumes"]["mysql_data"]
        if volume.get("external") or volume.get("name") != self.project + "_mysql_data":
            raise RuntimeError("Compose MySQL volume is not isolated.")
        print("Starting isolated Docker fullstack " + self.project + "...", flush=True)
        self.started = True
        build = ("--no-build", "--pull", "never") if self.skip_build else ("--build",)
        self.compose("up", "--detach", *build, timeout=1200)
        self.ready()
        self.check("Docker MySQL, Spring Boot and frontend proxy become ready")

    def report(self, label, params=None):
        path = "/api/reports/overview" + ("?" + urlencode(params) if params else "")
        report, headers = self.expect(label, "GET", path)
        assets = self.read("/api/assets")
        categories = self.read("/api/categories")
        maintenances = self.read("/api/maintenances")
        params = params or {}
        selected = [asset for asset in assets
                    if (not params.get("category_id") or asset["category_id"] == params["category_id"])
                    and (not params.get("status") or asset["status"] == params["status"])]
        groups = [category for category in categories
                  if not params.get("category_id") or category["id"] == params["category_id"]]
        expected_assets = {"total": len(selected), **{
            status: sum(asset["status"] == status for asset in selected)
            for status in ("active", "maintenance", "broken")}}
        expected_groups = []
        for category in groups:
            rows = [asset for asset in selected if asset["category_id"] == category["id"]]
            expected_groups.append({"category_id": category["id"], "category": category["name"],
                                    "total": len(rows), **{
                status: sum(asset["status"] == status for asset in rows)
                for status in ("active", "maintenance", "broken")}})
        ids = {asset["id"] for asset in selected}
        selected_maintenances = [row for row in maintenances if row["asset_id"] in ids]
        expected_maintenances = {"total": len(selected_maintenances), **{
            key: sum(row["status"] == status for row in selected_maintenances)
            for key, status in (("pending", "pending"), ("in_progress", "in-progress"), ("done", "done"))}}
        self.check(label + " asset and category counts match API data",
                   report["assets"] == expected_assets and report["categories"] == expected_groups)
        self.check(label + " maintenance counts match selected assets", report["maintenances"] == expected_maintenances)
        self.check(label + " disables stale caching", "no-store" in headers.get("Cache-Control", "").lower())
        return report

    def verify(self):
        status, html, _ = self.request("GET", "/", headers={"Accept": "text/html"})
        self.check("frontend serves the React entry page", status == 200 and b'id="root"' in html and b"/src/" in html)
        assets = self.read("/api/assets")
        categories = self.read("/api/categories")
        maintenances = self.read("/api/maintenances")
        baseline = (assets, categories, maintenances)
        self.check("frontend proxy exposes 50 seeded devices", len(assets) == 50)
        self.check("frontend proxy exposes all 11 category codes", {row["code"] for row in categories} == CATEGORY_CODES)
        self.check("frontend proxy exposes 20 joined maintenance records", len(maintenances) == 20 and all(
            row["asset_code"] and row["asset_name"] for row in maintenances))
        self.check("seed users remain five", self.mysql("SELECT COUNT(*) FROM users") == "5")
        self.check("all three device and maintenance states are represented",
                   {row["status"] for row in assets} == {"active", "maintenance", "broken"}
                   and {row["status"] for row in maintenances} == {"pending", "in-progress", "done"})
        before = self.report("initial Docker overview")
        for code in ("SRV", "COM", "SPC"):
            category = next(row for row in categories if row["code"] == code)
            selected, _ = self.expect("filter devices in new category " + code, "GET",
                                      "/api/assets?" + urlencode({"category_id": category["id"]}))
            self.check("new category " + code + " has seeded equipment",
                       bool(selected) and all(row["category_id"] == category["id"] for row in selected))
            self.report("Docker overview for " + code, {"category_id": category["id"]})
        scanned, _ = self.expect("scan canonical seeded code through frontend proxy", "GET", "/api/scan?assetCode=CAM-001")
        self.check("scan returns expected asset", scanned["asset_code"] == "CAM-001")
        status, image, headers = self.request("GET", scanned["qr_code_url"], headers={"Accept": "image/png"})
        self.check("QR proxy returns an actual 320px PNG", status == 200 and headers.get_content_type() == "image/png"
                   and image[:8] == b"\x89PNG\r\n\x1a\n" and len(image) > 24
                   and struct.unpack(">II", image[16:24]) == (320, 320))
        _, cors = self.expect("Docker backend accepts configured frontend CORS origin", "OPTIONS", "/api/assets",
                              origin=self.backend, headers={"Origin": self.frontend,
                                  "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type"})
        self.check("CORS grants only requested configured origin", cors.get("Access-Control-Allow-Origin") == self.frontend)
        token = uuid.uuid4().hex[:10]
        category = next(row for row in categories if row["code"] == "SRV")
        asset_body = {"asset_code": "DOCKER-" + token, "name": "May chu kiem thu Docker",
                      "category_id": category["id"], "status": "active", "purchase_price": "123456.78",
                      "location": "Temporary fullstack check"}
        asset, _ = self.expect("create asset through frontend proxy", "POST", "/api/assets", asset_body, 201)
        asset_path = "/api/assets/" + str(asset["id"])
        self.expect("duplicate code is rejected through Docker proxy", "POST", "/api/assets", asset_body, 409)
        asset_body.update({"name": "May chu da cap nhat Docker", "status": "maintenance"})
        updated, _ = self.expect("update asset through frontend proxy", "PUT", asset_path, asset_body)
        self.check("asset update persists complete data", updated["name"] == asset_body["name"]
                   and updated["status"] == "maintenance" and updated["purchase_price"] == 123456.78)
        maintenance_body = {"maintenance_code": "DOCKER-MNT-" + token, "asset_id": asset["id"],
                            "title": "Bao tri may chu Docker", "scheduled_date": "2026-12-20",
                            "status": "pending", "cost": "1000.50"}
        maintenance, _ = self.expect("create maintenance through frontend proxy", "POST", "/api/maintenances", maintenance_body, 201)
        maintenance_path = "/api/maintenances/" + str(maintenance["id"])
        maintenance_body.update({"status": "done", "completed_date": "2026-12-19", "result": "Fullstack verification complete"})
        completed, _ = self.expect("complete maintenance through Docker PUT", "PUT", maintenance_path, maintenance_body)
        self.check("maintenance completion is joined to the saved device", completed["asset_code"] == asset["asset_code"]
                   and completed["status"] == "done" and completed["cost"] == 1000.5)
        after = self.report("Docker overview after asset and maintenance changes")
        self.check("reports include saved device and completed maintenance",
                   after["assets"]["total"] == before["assets"]["total"] + 1
                   and after["maintenances"]["total"] == before["maintenances"]["total"] + 1
                   and after["maintenances"]["done"] == before["maintenances"]["done"] + 1)
        self.report("Docker combined report filter", {"category_id": category["id"], "status": "maintenance"})
        self.expect("maintenance history prevents accidental asset deletion", "DELETE", asset_path, status=409)
        self.expect("delete maintenance through Docker proxy", "DELETE", maintenance_path, status=204)
        self.expect("deleted maintenance is unavailable", "GET", maintenance_path, status=404)
        self.expect("delete unreferenced asset through Docker proxy", "DELETE", asset_path, status=204)
        self.expect("deleted asset is unavailable", "GET", asset_path, status=404)
        self.check("Docker CRUD leaves every seeded record unchanged",
                   (self.read("/api/assets"), self.read("/api/categories"), self.read("/api/maintenances")) == baseline)
        self.report("Docker overview after cleanup")

    def full_records(self, database="security_asset_db"):
        return tuple(self.mysql("SELECT * FROM " + table + " ORDER BY id", database) for table in TABLES)

    def verify_persistence(self):
        records = self.full_records()
        print("Restarting only the disposable fullstack to verify named-volume persistence...", flush=True)
        self.compose("stop", "frontend", "backend", "mysql")
        self.compose("up", "--detach", "--no-build", "--pull", "never")
        self.ready()
        self.check("all four tables survive Docker service stop/start", self.full_records() == records)
        self.check("frontend proxy recovers after Docker restart", len(self.read("/api/assets")) == 50)

    def verify_backup(self):
        print("Checking database backup and restore inside disposable MySQL...", flush=True)
        before = self.full_records()
        dump = self.directory / "snapshot.sql"
        common = ["--compose-file", str(COMPOSE), "--project-name", self.project, "--env-file", str(self.env_file)]
        self.run([sys.executable, str(ROOT / "database" / "backup.py"), *common,
                  "--database", "security_asset_db", "--output", str(dump)])
        self.check("backup writes a nonempty SQL file", dump.is_file() and dump.stat().st_size > 1000)
        self.check("backup does not modify the source data", self.full_records() == before)
        target = "security_restore_check"
        self.mysql("CREATE DATABASE " + target + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci", database=None)
        self.run([sys.executable, str(ROOT / "database" / "restore.py"), str(dump), *common,
                  "--database", target, "--confirm-restore"])
        self.check("restored backup matches all four tables including Unicode and decimals", self.full_records(target) == before)
        expected_fk = self.mysql("SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE "
                                 "FROM information_schema.REFERENTIAL_CONSTRAINTS "
                                 "WHERE CONSTRAINT_SCHEMA='security_asset_db' ORDER BY TABLE_NAME,CONSTRAINT_NAME", database=None)
        actual_fk = self.mysql("SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE "
                               "FROM information_schema.REFERENTIAL_CONSTRAINTS "
                               "WHERE CONSTRAINT_SCHEMA='security_restore_check' ORDER BY TABLE_NAME,CONSTRAINT_NAME", database=None)
        self.check("restore preserves foreign keys and history protection", bool(expected_fk) and actual_fk == expected_fk)
        self.check("restored foreign keys reference only the restored schema", self.mysql(
            "SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS "
            "WHERE CONSTRAINT_SCHEMA='security_restore_check' "
            "AND UNIQUE_CONSTRAINT_SCHEMA <> 'security_restore_check'", database=None) == "0")
        self.mysql("UPDATE assets SET name='Restore independence check' WHERE asset_code='CAM-001'", target)
        self.check("restoring into another schema leaves the source independent", self.full_records() == before)
        self.check("source API remains usable after backup and restore", len(self.read("/api/assets")) == 50)

    def save_result(self, success, error=None):
        ARTIFACTS.mkdir(parents=True, exist_ok=True)
        report = {"success": success, "project": self.project, "checks_passed": self.count,
                  "checks": self.checks, "finished_at": datetime.now(timezone.utc).isoformat()}
        if error:
            report["error"] = self.redact(str(error))
            logs = self.compose("logs", "--no-color", "--tail", "80", timeout=30, allow_failure=True)
            (ARTIFACTS / "failure.log").write_text(self.redact((logs.stdout + logs.stderr).decode("utf-8", errors="replace")), encoding="utf-8")
        (ARTIFACTS / "latest.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    def cleanup(self):
        if not self.started:
            return
        if not self.project.startswith("security-fullstack-check-"):
            raise RuntimeError("Refusing cleanup outside the disposable check project.")
        self.compose("down", "--volumes", "--remove-orphans", timeout=120)
        print("Removed only the isolated fullstack containers, network and data volume.", flush=True)


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-build", action="store_true", help="Reuse the check-only Docker images from a previous run.")
    args = parser.parse_args()
    if not shutil.which("docker"):
        parser.error("Docker is not on PATH.")
    for script in ("backup.py", "restore.py"):
        if not (ROOT / "database" / script).is_file():
            parser.error("Required backup tool is missing: database/" + script)
    with tempfile.TemporaryDirectory(prefix="security-fullstack-check-") as directory:
        verification = FullstackCheck(directory, args.skip_build)
        try:
            verification.start()
            verification.verify()
            verification.verify_persistence()
            verification.verify_backup()
            verification.save_result(True)
            print(f"All {verification.count} Docker fullstack/backup checks passed.", flush=True)
            print("Report: test-results/fullstack/latest.json", flush=True)
        except BaseException as error:
            verification.save_result(False, error)
            raise
        finally:
            verification.cleanup()


if __name__ == "__main__":
    main()
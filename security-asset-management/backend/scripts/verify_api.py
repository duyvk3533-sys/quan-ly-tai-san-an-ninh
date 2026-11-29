"""Black-box CRUD verification using an isolated MySQL container and a local Spring Boot JAR.

Run from backend: python scripts/verify_api.py
Requires Python 3, Docker, Java and Maven. JAVA_HOME is inherited from the caller.
Only this runner's container and Java/Maven processes are stopped during cleanup.
"""
import argparse
import json
import os
import re
import secrets
import shutil
import socket
import struct
import subprocess
import tempfile
import time
import uuid
import zipfile
from decimal import Decimal
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlparse
from urllib.request import Request, urlopen

PROJECT = Path(__file__).resolve().parents[1]
SCHEMA = PROJECT.parent / "database" / "init.sql"
JAR = PROJECT / "target" / "security-asset-api-0.0.1-SNAPSHOT.jar"
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def run(arguments, source=None, timeout=60):
    return subprocess.run(
        arguments, input=source, text=True, encoding="utf-8",
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
        creationflags=NO_WINDOW,
    )


def stop_process(process):
    if process is None or process.poll() is not None:
        return
    if os.name == "nt":
        # This PID belongs to a process started by this runner, including Maven children.
        result = run(["taskkill", "/PID", str(process.pid), "/T", "/F"], timeout=20)
        if result.returncode and process.poll() is None:
            process.kill()
    else:
        process.terminate()
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=10)


def is_iso_utc_timestamp(value):
    if not isinstance(value, str) or "T" not in value:
        return False
    try:
        parsed = datetime.fromisoformat(value[:-1] + "+00:00" if value.endswith("Z") else value)
    except ValueError:
        return False
    offset = parsed.utcoffset()
    return offset is not None and offset.total_seconds() == 0


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


class Verification:
    def __init__(self, image, skip_build, log_path):
        self.image = image
        self.skip_build = skip_build
        self.log_path = log_path
        self.container = "security-api-check-" + uuid.uuid4().hex[:12]
        self.password = secrets.token_hex(20)
        self.container_created = False
        self.java_process = None
        self.maven_process = None
        self.log_handle = None
        self.base_url = ""
        self.count = 0

    def check(self, label, condition=True):
        if not condition:
            raise AssertionError(label)
        self.count += 1
        print(f"PASS {label}", flush=True)

    def mysql(self, statement, database="security_asset_db"):
        arguments = [
            "docker", "exec", "-i", "-e", "MYSQL_PWD=" + self.password,
            self.container, "mysql", "-uroot", "--batch", "--raw",
            "--skip-column-names", "--default-character-set=utf8mb4",
        ]
        if database:
            arguments.append(database)
        result = run(arguments, statement)
        if result.returncode:
            raise RuntimeError("MySQL command failed: " + result.stderr.replace(self.password, "<test-password>"))
        return result.stdout.strip()

    def request(self, method, path, body=None, headers=None):
        request_headers = {"Accept": "application/json"}
        request_headers.update(headers or {})
        data = None
        if body is not None:
            data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode("utf-8")
            request_headers["Content-Type"] = "application/json"
        request = Request(self.base_url + path, data=data, method=method, headers=request_headers)
        try:
            response = urlopen(request, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            status = response.code
            raw = response.read().decode("utf-8")
            response_headers = response.headers
        content = None
        if raw.strip():
            try:
                content = json.loads(raw)
            except json.JSONDecodeError:
                content = raw
        return status, content, response_headers

    def expect(self, label, method, path, body=None, status=200, headers=None):
        actual_status, content, response_headers = self.request(method, path, body, headers)
        if actual_status != status:
            rendered = json.dumps(content, ensure_ascii=False)[:900]
            raise AssertionError(f"{label}: expected {status}, got {actual_status}; body={rendered}")
        self.check(label)
        if status >= 400:
            self.check(label + " returns structured error", isinstance(content, dict) and "trace" not in content)
        return content, response_headers

    def request_binary(self, method, path, headers=None):
        request_headers = {"Accept": "image/png"}
        request_headers.update(headers or {})
        request = Request(self.base_url + path, method=method, headers=request_headers)
        try:
            response = urlopen(request, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            return response.code, response.read(), response.headers

    def decode_qr(self, image):
        if not hasattr(self, "qr_core_path"):
            self.qr_core_path = self.log_path.parent / "zxing-core.jar"
            with zipfile.ZipFile(JAR) as archive:
                self.qr_core_path.write_bytes(archive.read("BOOT-INF/lib/core-3.5.4.jar"))
        image_path = self.log_path.parent / ("qr-" + uuid.uuid4().hex + ".png")
        image_path.write_bytes(image)
        result = run([
            self.java_executable, "-Dfile.encoding=UTF-8", "--class-path",
            str(self.qr_core_path), str(PROJECT / "scripts" / "DecodeQr.java"),
            str(image_path),
        ], timeout=60)
        if result.returncode:
            raise RuntimeError("Could not decode actual HTTP QR image: " + result.stderr)
        return result.stdout

    def verify_qr(self, label, asset):
        path = asset["qr_code_url"]
        self.check(label + " metadata is generated from stored code",
                   asset.get("qr_data") == asset["asset_code"]
                   and path == f"/api/assets/{asset['id']}/qr")
        status, image, headers = self.request_binary("GET", path)
        self.check(label + " PNG endpoint", status == 200)
        self.check(label + " PNG content type",
                   headers.get_content_type() == "image/png")
        self.check(label + " PNG signature and dimensions",
                   len(image) >= 24 and image[:8] == b"\x89PNG\r\n\x1a\n"
                   and struct.unpack(">II", image[16:24]) == (320, 320))
        self.check(label + " disables stale image caching",
                   "no-store" in headers.get("Cache-Control", "").lower())
        filename = headers.get_filename() or ""
        self.check(label + " safe numeric filename",
                   re.fullmatch(r"[A-Za-z0-9._-]+\.png", filename) is not None
                   and re.search(rf"(?<!\d){asset['id']}(?!\d)", filename) is not None
                   and asset["asset_code"] not in filename)
        self.check(label + " decodes to canonical stored code",
                   self.decode_qr(image) == asset["asset_code"])

    def expect_qr_error(self, label, path, expected_status):
        status, raw, headers = self.request_binary("GET", path)
        self.check(label, status == expected_status)
        try:
            content = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            raise AssertionError(label + ": expected structured JSON, got " + repr(raw[:200]))
        self.check(label + " returns JSON despite image Accept",
                   headers.get_content_type() == "application/json"
                   and isinstance(content, dict) and content.get("status") == expected_status
                   and "trace" not in content)

    def start_database(self):
        print("Starting isolated MySQL container " + self.container, flush=True)
        result = run([
            "docker", "run", "--detach", "--rm", "--name", self.container,
            "--env", "MYSQL_ROOT_PASSWORD=" + self.password,
            "--env", "MYSQL_DATABASE=security_asset_db",
            "--env", "MYSQL_USER=api_test",
            "--env", "MYSQL_PASSWORD=" + self.password,
            "--publish", "127.0.0.1::3306",
            "--tmpfs", "/var/lib/mysql",
            self.image, "--character-set-server=utf8mb4",
            "--collation-server=utf8mb4_unicode_ci",
        ], timeout=300)
        if result.returncode:
            raise RuntimeError("Could not start test MySQL: " + result.stderr.replace(self.password, "<test-password>"))
        self.container_created = True
        deadline = time.monotonic() + 120
        while True:
            result = run([
                "docker", "exec", "-e", "MYSQL_PWD=" + self.password,
                self.container, "mysqladmin", "-h127.0.0.1", "-uroot", "ping", "--silent",
            ], timeout=15)
            if result.returncode == 0:
                break
            if time.monotonic() > deadline:
                raise RuntimeError("Test MySQL did not become ready within 120 seconds.")
            time.sleep(1)
        self.mysql(SCHEMA.read_text(encoding="utf-8-sig"), database=None)
        result = run(["docker", "port", self.container, "3306/tcp"])
        if result.returncode:
            raise RuntimeError("Could not determine test MySQL port.")
        host_port = result.stdout.strip().splitlines()[0]
        if not host_port.startswith("127.0.0.1:"):
            raise RuntimeError("Test database port is not bound only to loopback.")
        self.db_port = int(host_port.rsplit(":", 1)[1])
        print("MySQL " + self.mysql("SELECT VERSION()") + " initialized from database/init.sql", flush=True)

    def start_application(self):
        app_port = free_port()
        self.base_url = f"http://127.0.0.1:{app_port}"
        environment = os.environ.copy()
        # Override the caller's database/configuration values; use only this isolated database.
        for key in ("SPRING_CONFIG_LOCATION", "SPRING_CONFIG_ADDITIONAL_LOCATION"):
            environment.pop(key, None)
        environment.update({
            "PORT": str(app_port), "SERVER_PORT": str(app_port), "SERVER_ADDRESS": "127.0.0.1",
            "DB_HOST": "127.0.0.1", "DB_PORT": str(self.db_port),
            "DB_NAME": "security_asset_db", "DB_USER": "api_test", "DB_PASS": self.password,
            "SPRING_CONFIG_IMPORT": "", "SPRING_PROFILES_ACTIVE": "",
            "CORS_ALLOWED_ORIGINS": "http://localhost:5173,http://127.0.0.1:5173",
            "SPRING_DATASOURCE_URL": (
                f"jdbc:mysql://127.0.0.1:{self.db_port}/security_asset_db"
                "?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&characterEncoding=UTF-8"
            ),
            "SPRING_DATASOURCE_USERNAME": "api_test",
            "SPRING_DATASOURCE_PASSWORD": self.password,
            "SPRING_SQL_INIT_MODE": "never",
        })
        self.log_handle = self.log_path.open("wb")
        if not self.skip_build:
            maven = shutil.which("mvn.cmd" if os.name == "nt" else "mvn")
            if not maven:
                raise RuntimeError("Maven is not on PATH.")
            print("Building the Spring Boot JAR with Maven package...", flush=True)
            self.maven_process = subprocess.Popen(
                [maven, "-B", "-ntp", "package"], cwd=PROJECT, env=environment,
                stdout=self.log_handle, stderr=subprocess.STDOUT, shell=os.name == "nt",
                creationflags=NO_WINDOW,
            )
            try:
                exit_code = self.maven_process.wait(timeout=900)
            except subprocess.TimeoutExpired:
                stop_process(self.maven_process)
                raise RuntimeError("Maven package timed out after 15 minutes.")
            if exit_code:
                raise RuntimeError(f"Maven package failed with exit code {exit_code}.")
        if not JAR.is_file():
            raise RuntimeError("JAR not found: " + str(JAR))
        java_home = environment.get("JAVA_HOME")
        java_name = "java.exe" if os.name == "nt" else "java"
        java = str(Path(java_home) / "bin" / java_name) if java_home else shutil.which(java_name)
        if not java or not Path(java).is_file():
            raise RuntimeError("Java was not found; set JAVA_HOME or add Java to PATH.")
        self.java_executable = java
        print("Starting Spring Boot on an isolated loopback port...", flush=True)
        self.java_process = subprocess.Popen(
            [java, "-jar", str(JAR)], cwd=PROJECT, env=environment,
            stdout=self.log_handle, stderr=subprocess.STDOUT, creationflags=NO_WINDOW,
        )
        deadline = time.monotonic() + 120
        while True:
            if self.java_process.poll() is not None:
                raise RuntimeError("Spring Boot exited before becoming ready.")
            try:
                status, _, _ = self.request("GET", "/api/categories")
                if status == 200:
                    return
            except (URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
                pass
            if time.monotonic() > deadline:
                raise RuntimeError("Spring Boot did not become ready within 120 seconds.")
            time.sleep(1)

    def verify(self):
        token = uuid.uuid4().hex[:8]
        categories, _ = self.expect("category collection", "GET", "/api/categories")
        assets, _ = self.expect("asset collection", "GET", "/api/assets")
        self.check("collections remain plain arrays", isinstance(categories, list) and isinstance(assets, list))
        self.check("all seeded data is visible", len(categories) == 5 and len(assets) == 15)
        cam_category = next(item for item in categories if item["code"] == "CAM")
        cam_asset = next(item for item in assets if item["asset_code"] == "CAM-001")
        self.verify_qr("seeded asset QR", cam_asset)
        for prefix in ("/api/scan/", "/scan/"):
            scanned, _ = self.expect("scan path lookup " + prefix, "GET",
                                     prefix + quote("cam-001", safe=""))
            self.check("scan path returns canonical asset " + prefix,
                       scanned["id"] == cam_asset["id"] and scanned["qr_data"] == "CAM-001"
                       and scanned["category"] == cam_category["name"])
        for prefix in ("/api/scan", "/scan"):
            scanned, _ = self.expect("scan query lookup " + prefix, "GET",
                                     prefix + "?" + urlencode({"assetCode": "  cam-001  "}))
            self.check("scan query trims and returns canonical asset " + prefix,
                       scanned["id"] == cam_asset["id"] and scanned["qr_data"] == "CAM-001")
        self.expect("unknown scan code", "GET", "/api/scan/UNKNOWN-" + token, status=404)
        for label, query in (
            ("missing scan query code", ""),
            ("blank scan query code", "?" + urlencode({"assetCode": " \t\n"})),
            ("overlength scan query code", "?" + urlencode({"assetCode": "x" * 51})),
        ):
            self.expect(label, "GET", "/api/scan" + query, status=400)
        self.expect("overlength scan path code", "GET", "/api/scan/" + "x" * 51, status=400)
        self.expect_qr_error("unknown asset PNG", "/api/assets/2147483647/qr", 404)
        self.expect_qr_error("nonpositive asset PNG id", "/api/assets/0/qr", 400)
        self.expect_qr_error("malformed asset PNG id", "/api/assets/abc/qr", 400)
        for path in ("/api/scan/CAM-001", "/scan/CAM-001",
                     "/scan?" + urlencode({"assetCode": "CAM-001"})):
            _, scan_headers = self.expect("scan CORS " + path, "GET", path,
                                          headers={"Origin": "http://localhost:5173"})
            self.check("scan CORS echoes allowed origin " + path,
                       scan_headers.get("Access-Control-Allow-Origin") == "http://localhost:5173")
        png_status, _, png_headers = self.request_binary("GET", cam_asset["qr_code_url"],
                                                       headers={"Origin": "http://localhost:5173"})
        self.check("QR PNG CORS echoes allowed origin",
                   png_status == 200 and png_headers.get("Access-Control-Allow-Origin") == "http://localhost:5173")
        self.check("asset API keeps category label and snake_case",
                   cam_asset["category"] == cam_category["name"]
                   and cam_asset["category_id"] == cam_category["id"]
                   and {"asset_code", "assigned_user_id", "purchase_date", "warranty_expiry_date"} <= cam_asset.keys())
        repeated_assets, _ = self.expect("repeat asset collection", "GET", "/api/assets")
        repeated_categories, _ = self.expect("repeat category collection", "GET", "/api/categories")
        self.check("collection ordering is deterministic",
                   [item["id"] for item in assets] == [item["id"] for item in repeated_assets]
                   and [item["id"] for item in categories] == [item["id"] for item in repeated_categories])

        category_body = {
            "code": "API-" + token, "name": "Danh mục thử O'Brien " + token,
            "description": "Dữ liệu thử '; DROP TABLE categories; --",
            "maintenance_interval_days": 90,
        }
        category, location = self.expect("create category", "POST", "/api/categories", category_body, 201)
        category_id = category["id"]
        category_path = f"/api/categories/{category_id}"
        self.check("category Location header", urlparse(location.get("Location", "")).path == category_path)
        self.check("category timestamps serialize as ISO UTC strings",
                   all(is_iso_utc_timestamp(category.get(field)) for field in ("created_at", "updated_at")))
        self.check("category round trip preserves Vietnamese and injection-like text",
                   all(category.get(key) == value for key, value in category_body.items()))
        read_category, _ = self.expect("read category detail", "GET", category_path)
        self.check("read created category", read_category["id"] == category_id)

        self.expect("duplicate category code", "POST", "/api/categories",
                    {**category_body, "code": category_body["code"].lower(), "name": "Unique " + token}, 409)
        self.expect("duplicate category name", "POST", "/api/categories",
                    {**category_body, "code": "OTHER-" + token, "name": category_body["name"].upper()}, 409)
        for label, change in [
            ("blank category code", {"code": " \t\n"}),
            ("long category code", {"code": "x" * 51}),
            ("long category name", {"name": "x" * 101}),
            ("zero category maintenance interval", {"maintenance_interval_days": 0}),
            ("negative category maintenance interval", {"maintenance_interval_days": -1}),
            ("fractional category maintenance interval", {"maintenance_interval_days": 1.5}),
        ]:
            self.expect(label, "POST", "/api/categories", {**category_body, **change}, 400)
        self.expect("missing required category fields", "POST", "/api/categories", {}, 400)
        self.expect("unknown category field", "POST", "/api/categories",
                    {**category_body, "unexpected_field": True}, 400)
        self.expect("malformed JSON", "POST", "/api/categories", b'{"code":', 400)

        category_update = {"code": category_body["code"], "name": "Danh mục đã sửa " + token}
        category, _ = self.expect("replace category", "PUT", category_path, category_update)
        self.check("category PUT clears omitted nullable values",
                   category["name"] == category_update["name"]
                   and category.get("description") is None
                   and category.get("maintenance_interval_days") is None)
        self.expect("category PUT duplicate code", "PUT", category_path,
                    {"code": "CAM", "name": category_update["name"]}, 409)
        category_after_conflict, _ = self.expect("category after rejected update", "GET", category_path)
        self.check("rejected category update preserves data",
                   category_after_conflict["code"] == category_body["code"])

        staff_id = int(self.mysql("SELECT id FROM users WHERE username='staff_guard1'"))
        asset_body = {
            "asset_code": "API-ASSET-" + token,
            "name": "Camera thử O'Brien '; DROP TABLE assets; -- " + token,
            "category_id": category_id, "assigned_user_id": staff_id,
            "location": "Tầng 2 - Phòng thử", "purchase_date": "2026-11-28",
            "warranty": "24 tháng", "serial": "API-SERIAL-" + token,
            "description": "Thiết bị thử nghiệm tiếng Việt",
            "manufacturer": "Hãng mẫu", "model": "MODEL-TEST",
            "supplier": "Nhà cung cấp mẫu", "purchase_price": 1234500.25,
            "warranty_expiry_date": "2028-11-28",
        }
        asset, asset_location = self.expect("create asset", "POST", "/api/assets", asset_body, 201)
        asset_id = asset["id"]
        asset_path = f"/api/assets/{asset_id}"
        self.verify_qr("created asset QR", asset)
        for field, forged in (("qr_data", "FORGED"), ("qr_code_url", "/unexpected.png")):
            self.expect("read-only QR field rejected " + field, "POST", "/api/assets",
                        {**asset_body, field: forged}, 400)
        self.expect("read-only QR field rejected on update", "PUT", asset_path,
                    {**asset_body, "qr_data": "FORGED"}, 400)
        self.check("asset Location header", urlparse(asset_location.get("Location", "")).path == asset_path)
        self.check("asset timestamps serialize as ISO UTC strings",
                   all(is_iso_utc_timestamp(asset.get(field)) for field in ("created_at", "updated_at")))
        self.check("asset defaults and relationship labels",
                   asset["status"] == "active" and asset["assigned_user_id"] == staff_id
                   and asset["category"] == category_update["name"])
        self.check("asset details and decimal survive round trip",
                   asset["name"] == asset_body["name"] and asset["description"] == asset_body["description"]
                   and asset["purchase_date"] == "2026-11-28"
                   and asset["warranty_expiry_date"] == "2028-11-28"
                   and Decimal(str(asset["purchase_price"])) == Decimal("1234500.25"))
        self.expect("read asset detail", "GET", asset_path)
        self.expect("duplicate asset code", "POST", "/api/assets",
                    {**asset_body, "asset_code": asset_body["asset_code"].lower()}, 409)
        asset_invalid_cases = [
            ("missing category reference", {"category_id": 2147483647}),
            ("missing assigned user", {"assigned_user_id": 2147483647}),
            ("negative category id", {"category_id": -1}),
            ("negative assigned user id", {"assigned_user_id": -1}),
            ("fractional category id", {"category_id": 1.5}),
            ("fractional assigned user id", {"assigned_user_id": 1.5}),
            ("invalid asset status", {"status": "invalid"}),
            ("negative purchase price", {"purchase_price": -0.01}),
            ("excess purchase precision", {"purchase_price": 12.345}),
            ("excess purchase integer digits", {"purchase_price": 10000000000000}),
            ("warranty before purchase", {"warranty_expiry_date": "2026-11-27"}),
            ("invalid purchase date", {"purchase_date": "2026-02-30"}),
            ("unknown asset field", {"unexpected_field": True}),
            ("blank asset name", {"name": " \t\n"}),
        ]
        for field, limit in [
            ("asset_code", 50), ("name", 255), ("location", 255), ("warranty", 100),
            ("serial", 100), ("manufacturer", 150), ("model", 100), ("supplier", 150),
        ]:
            asset_invalid_cases.append(("long asset " + field, {field: "x" * (limit + 1)}))
        for label, change in asset_invalid_cases:
            self.expect(label, "POST", "/api/assets", {**asset_body, **change}, 400)
        self.expect("missing required asset fields", "POST", "/api/assets", {}, 400)

        renamed_category = {**category_update, "name": "Danh mục đổi tên " + token}
        self.expect("rename category in use", "PUT", category_path, renamed_category)
        asset_after_rename, _ = self.expect("read asset after category rename", "GET", asset_path)
        self.check("asset reads current category name", asset_after_rename["category"] == renamed_category["name"])
        self.expect("cannot delete category with assets", "DELETE", category_path, status=409)
        self.expect("cannot delete asset with maintenance history", "DELETE",
                    f"/api/assets/{cam_asset['id']}", status=409)

        full_update = {
            "asset_code": asset_body["asset_code"], "name": "Thiết bị đang bảo trì " + token,
            "category_id": category_id, "status": "maintenance", "assigned_user_id": staff_id,
        }
        updated_asset, _ = self.expect("replace asset with maintenance status", "PUT", asset_path, full_update)
        self.check("asset status update", updated_asset["status"] == "maintenance")
        minimal_update = {
            "asset_code": asset_body["asset_code"], "name": "Thiết bị đã cập nhật " + token,
            "category_id": category_id,
        }
        updated_asset, _ = self.expect("replace asset with minimal fields", "PUT", asset_path, minimal_update)
        nullable_fields = (
            "assigned_user_id", "location", "purchase_date", "warranty", "serial", "description",
            "manufacturer", "model", "supplier", "purchase_price", "warranty_expiry_date",
        )
        self.check("asset PUT clears omitted optional fields",
                   all(field in updated_asset and updated_asset[field] is None for field in nullable_fields))
        self.check("asset PUT defaults omitted status to active", updated_asset["status"] == "active")
        self.expect("asset PUT duplicate code", "PUT", asset_path,
                    {**minimal_update, "asset_code": "CAM-001"}, 409)
        asset_after_conflict, _ = self.expect("asset after rejected update", "GET", asset_path)
        self.check("rejected asset update preserves data",
                   asset_after_conflict["asset_code"] == asset_body["asset_code"])

        for resource in ("categories", "assets"):
            for invalid_id in ("0", "-1", "abc", "2147483648"):
                self.expect("invalid " + resource + " path id " + invalid_id,
                            "GET", f"/api/{resource}/{invalid_id}", status=400)
            self.expect("missing " + resource + " detail", "GET",
                        f"/api/{resource}/2147483647", status=404)
            self.expect("missing " + resource + " delete", "DELETE",
                        f"/api/{resource}/2147483647", status=404)
        self.expect("missing category update", "PUT", "/api/categories/2147483647", category_update, 404)
        self.expect("missing asset update", "PUT", "/api/assets/2147483647",
                    {**minimal_update, "category_id": cam_category["id"]}, 404)

        _, cors_headers = self.expect("allowed CORS origin", "GET", "/api/categories",
                                      headers={"Origin": "http://localhost:5173"})
        self.check("CORS echoes allowed origin",
                   cors_headers.get("Access-Control-Allow-Origin") == "http://localhost:5173")
        cors_status, _, preflight_headers = self.request("OPTIONS", "/api/assets", headers={
            "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        })
        self.check("CORS preflight permits JSON POST",
                   cors_status in (200, 204)
                   and preflight_headers.get("Access-Control-Allow-Origin") == "http://localhost:5173"
                   and "POST" in preflight_headers.get("Access-Control-Allow-Methods", "").upper()
                   and "content-type" in preflight_headers.get("Access-Control-Allow-Headers", "").lower())
        _, _, denied_headers = self.request("GET", "/api/categories", headers={"Origin": "http://untrusted.invalid"})
        self.check("CORS does not allow untrusted origin",
                   denied_headers.get("Access-Control-Allow-Origin") is None)

        special_code = ("QR/ĐẶC-BIỆT ?#%+';" + token).ljust(50, "Z")
        special_asset, _ = self.expect("create asset with URL-reserved Unicode code", "POST", "/api/assets", {
            "asset_code": special_code, "name": "QR Unicode và ký tự đặc biệt", "category_id": category_id,
        }, 201)
        self.verify_qr("Unicode and URL-reserved asset QR", special_asset)
        for prefix in ("/api/scan", "/scan"):
            special_scan, _ = self.expect("Unicode scan query " + prefix, "GET",
                                         prefix + "?" + urlencode({"assetCode": special_code.lower()}))
            self.check("Unicode scan returns stored canonical code " + prefix,
                       special_scan["id"] == special_asset["id"] and special_scan["qr_data"] == special_code)
        self.expect("delete extra QR asset", "DELETE", f"/api/assets/{special_asset['id']}", status=204)

        renamed_code = "QR-RENAMED-" + token
        renamed_asset, _ = self.expect("rename asset code updates QR metadata", "PUT", asset_path,
                                      {**minimal_update, "asset_code": renamed_code})
        self.check("asset QR image URL stays stable after code rename",
                   renamed_asset["qr_code_url"] == asset["qr_code_url"])
        self.verify_qr("renamed asset QR", renamed_asset)
        self.expect("old QR payload no longer resolves after rename", "GET",
                    "/api/scan/" + quote(asset_body["asset_code"], safe=""), status=404)
        renamed_scan, _ = self.expect("new QR payload resolves after rename", "GET",
                                     "/scan/" + quote(renamed_code, safe=""))
        self.check("renamed scan returns current canonical QR payload",
                   renamed_scan["id"] == asset_id and renamed_scan["qr_data"] == renamed_code)

        self.expect("delete created asset", "DELETE", asset_path, status=204)
        self.expect_qr_error("deleted asset PNG returns 404", asset["qr_code_url"], 404)
        self.expect("deleted QR payload returns 404", "GET",
                    "/api/scan/" + quote(renamed_code, safe=""), status=404)
        self.expect("deleted asset returns 404", "GET", asset_path, status=404)
        self.expect("delete category after asset removal", "DELETE", category_path, status=204)
        self.expect("deleted category returns 404", "GET", category_path, status=404)
        final_categories, _ = self.expect("final category collection", "GET", "/api/categories")
        final_assets, _ = self.expect("final asset collection", "GET", "/api/assets")
        self.check("seed rows survive CRUD and injection-like data",
                   len(final_categories) == 5 and len(final_assets) == 15)
        self.check("four core tables remain intact",
                   self.mysql("SELECT COUNT(*) FROM information_schema.TABLES "
                              "WHERE TABLE_SCHEMA='security_asset_db'") == "4")

    def show_log_tail(self):
        if self.log_handle:
            self.log_handle.flush()
        if self.log_path.exists():
            lines = self.log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-90:]
            print("\n--- Maven / Spring Boot log tail ---", flush=True)
            print("\n".join(lines).replace(self.password, "<test-password>"), flush=True)

    def cleanup(self):
        failures = []
        for process in (self.java_process, self.maven_process):
            try:
                stop_process(process)
            except (OSError, subprocess.SubprocessError) as error:
                failures.append("Could not stop own process: " + str(error))
        if self.log_handle:
            self.log_handle.close()
            self.log_handle = None
        if self.container_created:
            try:
                result = run(["docker", "rm", "--force", self.container], timeout=30)
                if result.returncode:
                    failures.append("Could not remove own MySQL container: " + result.stderr)
                else:
                    print("Removed isolated MySQL container.", flush=True)
            except (OSError, subprocess.SubprocessError) as error:
                failures.append("Could not remove own MySQL container: " + str(error))
        if failures:
            raise RuntimeError("; ".join(failures).replace(self.password, "<test-password>"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mysql-image", default="mysql:8.0")
    parser.add_argument("--skip-build", action="store_true", help="Use the already packaged JAR.")
    arguments = parser.parse_args()
    if not SCHEMA.is_file():
        parser.error("database/init.sql was not found.")
    if not shutil.which("docker"):
        parser.error("Docker is not on PATH.")
    with tempfile.TemporaryDirectory(prefix="security-api-check-") as directory:
        verification = Verification(arguments.mysql_image, arguments.skip_build, Path(directory) / "backend.log")
        try:
            verification.start_database()
            verification.start_application()
            verification.verify()
            print(f"All {verification.count} HTTP/API checks passed.", flush=True)
        except BaseException:
            verification.show_log_tail()
            raise
        finally:
            verification.cleanup()


if __name__ == "__main__":
    main()

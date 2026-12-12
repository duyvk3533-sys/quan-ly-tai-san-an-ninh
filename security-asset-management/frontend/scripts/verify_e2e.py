"""Run browser E2E checks against a disposable MySQL, Spring Boot and Vite stack.

Run: python frontend/scripts/verify_e2e.py [--skip-build]
Requires Java 21, Maven, Docker, Node and frontend npm dependencies, plus
Chromium installed by: npx playwright install chromium
The runner never connects to the project's existing database or containers.
"""
import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

FRONTEND = Path(__file__).resolve().parents[1]
PROJECT = FRONTEND.parent
SPEC = importlib.util.spec_from_file_location(
    "isolated_api_verification", PROJECT / "backend" / "scripts" / "verify_api.py"
)
API = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(API)


def tail(path, password):
    if path.exists():
        print("\n" + path.name + " (last 60 lines):", flush=True)
        print("\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-60:])
              .replace(password, "<test-password>"), flush=True)


def wait_for_frontend(process, origin):
    deadline = time.monotonic() + 90
    while True:
        if process.poll() is not None:
            raise RuntimeError("Vite exited before becoming ready.")
        try:
            with urlopen(origin + "/api/categories", timeout=3) as response:
                if response.code == 200 and isinstance(json.load(response), list):
                    return
        except (URLError, TimeoutError, ConnectionError, json.JSONDecodeError):
            pass
        if time.monotonic() > deadline:
            raise RuntimeError("Vite proxy did not become ready within 90 seconds.")
        time.sleep(0.3)


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mysql-image", default="mysql:8.0")
    parser.add_argument("--skip-build", action="store_true", help="Use the already packaged backend JAR.")
    args = parser.parse_args()
    node = shutil.which("node")
    vite = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"
    playwright = FRONTEND / "node_modules" / "@playwright" / "test" / "cli.js"
    if not node or not vite.is_file() or not playwright.is_file():
        parser.error("Node/frontend dependencies missing. Run npm ci in frontend first.")
    if not shutil.which("docker"):
        parser.error("Docker is not on PATH.")
    vite_process = None
    test_process = None
    vite_log = None
    with tempfile.TemporaryDirectory(prefix="security-browser-check-") as directory:
        temp = Path(directory)
        verification = API.Verification(args.mysql_image, args.skip_build, temp / "backend.log")
        try:
            verification.start_database()
            frontend_origin = "http://127.0.0.1:" + str(API.free_port())
            # Bind this isolated browser's random origin without changing app defaults.
            verification.allowed_origins = frontend_origin
            verification.start_application()
            environment = os.environ.copy()
            for key in list(environment):
                if key.startswith("VITE_") or key.startswith("E2E_"):
                    environment.pop(key)
            # Process environment takes precedence over .env files in Vite.
            environment.update({
                "VITE_API_BASE_URL": "/api",
                "API_PROXY_TARGET": verification.base_url,
                "NODE_ENV": "development",
                "E2E_BASE_URL": frontend_origin,
                "CI": "1", "FORCE_COLOR": "0",
            })
            vite_log = (temp / "vite.log").open("wb")
            print("Starting Vite on an isolated loopback port...", flush=True)
            vite_process = subprocess.Popen(
                [node, str(vite), "--host", "127.0.0.1", "--port", frontend_origin.rsplit(":", 1)[1], "--strictPort", "--mode", "e2e"],
                cwd=FRONTEND, env=environment, stdout=vite_log, stderr=subprocess.STDOUT,
                creationflags=API.NO_WINDOW,
            )
            wait_for_frontend(vite_process, frontend_origin)
            for phase in ("main", "empty"):
                if phase == "empty":
                    # Only this runner's disposable MySQL is changed. There is no production
                    # Maintenance DELETE endpoint; do not introduce one to clean test data.
                    verification.mysql("DELETE FROM maintenances; DELETE FROM assets;")
                environment["E2E_PHASE"] = phase
                print("Running Chromium E2E phase: " + phase, flush=True)
                test_process = subprocess.Popen(
                    [node, str(playwright), "test", "--config=playwright.config.js"],
                    cwd=FRONTEND, env=environment, creationflags=API.NO_WINDOW,
                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                    text=True, encoding="utf-8", errors="replace",
                )
                try:
                    test_output, _ = test_process.communicate(timeout=900)
                    print(test_output, flush=True)
                    code = test_process.returncode
                except subprocess.TimeoutExpired as error:
                    raise RuntimeError("Browser tests timed out after 15 minutes.") from error
                if code:
                    raise RuntimeError(f"Chromium {phase} E2E phase failed with exit code {code}.")
            print("All browser E2E phases passed. Reports: frontend/test-results/e2e/", flush=True)
        except BaseException:
            artifacts = FRONTEND / "test-results" / "e2e"
            artifacts.mkdir(parents=True, exist_ok=True)
            if verification.log_handle:
                verification.log_handle.flush()
            if vite_log:
                vite_log.flush()
            for name in ("backend.log", "vite.log"):
                source = temp / name
                if source.exists():
                    (artifacts / ("failure-" + name)).write_text(
                        source.read_text(encoding="utf-8", errors="replace").replace(verification.password, "<test-password>"),
                        encoding="utf-8",
                    )
            verification.show_log_tail()
            if vite_log:
                vite_log.flush()
            tail(temp / "vite.log", verification.password)
            raise
        finally:
            failures = []
            for process in (test_process, vite_process):
                try:
                    API.stop_process(process)
                except (OSError, subprocess.SubprocessError) as error:
                    failures.append(str(error))
            if vite_log:
                vite_log.close()
            try:
                verification.cleanup()
            except (OSError, subprocess.SubprocessError, RuntimeError) as error:
                failures.append(str(error))
            if failures:
                raise RuntimeError("Cleanup failed: " + "; ".join(failures))


if __name__ == "__main__":
    main()

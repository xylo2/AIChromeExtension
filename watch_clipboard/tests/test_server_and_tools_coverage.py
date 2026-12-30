# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Couverture HTTP de _StatusRequestHandler, generate_icons, watcher et native_host."""

import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.test_runner import run_node_tests
from clipboard_watcher.watcher import ClipboardWatcher
from install_native_host import NativeHostInstaller
import tools.generate_icons as gen_icons_mod


class _FakeHandler(_StatusRequestHandler):
    """Instancie _StatusRequestHandler en mémoire sans socket réseau."""

    def __init__(
        self,
        method: str,
        path: str,
        body: bytes = b"",
        headers: dict | None = None,
        target_dir: str = ".",
        api_token: str = "",
        allowed_origin: str = "",
        assembler_ref: object = None,
    ) -> None:
        self.command = method
        self.path = path
        self.request_version = "HTTP/1.1"
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        hdrs = {"Host": "127.0.0.1", **(headers or {})}
        if body and "Content-Length" not in hdrs:
            hdrs["Content-Length"] = str(len(body))
        self.headers = hdrs  # type: ignore[assignment]
        self.target_dir = target_dir
        self.api_token = api_token
        self.allowed_origin = allowed_origin
        self.assembler_ref = assembler_ref
        self.status_code: int = 0
        self.sent_headers: dict[str, str] = {}

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status_code = code

    def send_header(self, keyword: str, value: str) -> None:
        self.sent_headers[keyword] = value

    def end_headers(self) -> None:
        pass

    def response_json(self) -> dict:
        raw = self.wfile.getvalue().decode("utf-8")
        return json.loads(raw) if raw else {}


class TestServerAndToolsCoverage(unittest.TestCase):
    """Couvre les branches HTTP de _StatusRequestHandler, generate_icons et watcher."""

    def test_status_handler_routes_git_and_streaming_tests(self) -> None:
        """Vérifie les réponses HTTP des routes GET/POST et le timeout d'exécution."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            asm.process_text("=== FILE_PART: pkg/a.py | 1/2 ===\nx = 1\n")
            asm.process_text("=== FILE: pkg/b.py ===\ny = 2\n")

            h_opt = _FakeHandler(
                "OPTIONS",
                "/status",
                headers={"Origin": "chrome-extension://abc"},
                target_dir=tmp_dir,
            )
            h_opt.do_OPTIONS()
            self.assertEqual(h_opt.status_code, 204)

            h_unauth = _FakeHandler(
                "GET", "/status", target_dir=tmp_dir, api_token="secret"
            )
            h_unauth.do_GET()
            self.assertEqual(h_unauth.status_code, 401)

            h_unauth_post = _FakeHandler(
                "POST", "/shutdown", target_dir=tmp_dir, api_token="secret"
            )
            h_unauth_post.do_POST()
            self.assertEqual(h_unauth_post.status_code, 401)

            for bad_hdr in (
                "",
                "../evil.py",
                "pkg/a.py | 0/2",
                "pkg/a.py | 2/2",
                "pkg/a.py | 1/2",
            ):
                h_rf = _FakeHandler(
                    "GET",
                    f"/read-file?header={bad_hdr}",
                    target_dir=tmp_dir,
                    assembler_ref=asm,
                )
                h_rf.do_GET()
                self.assertIn(h_rf.status_code, (200, 404))

            h_full = _FakeHandler(
                "GET",
                "/read-file?header=pkg/b.py",
                target_dir=tmp_dir,
                assembler_ref=asm,
            )
            h_full.do_GET()
            self.assertEqual(h_full.status_code, 200)

            h_404 = _FakeHandler("GET", "/unknown", target_dir=tmp_dir)
            h_404.do_GET()
            self.assertEqual(h_404.status_code, 404)

            h_post_404 = _FakeHandler("POST", "/unknown", target_dir=tmp_dir)
            h_post_404.do_POST()
            self.assertEqual(h_post_404.status_code, 404)

            h_nogit = _FakeHandler("GET", "/git-status", target_dir=tmp_dir)
            h_nogit.do_GET()
            self.assertEqual(h_nogit.status_code, 400)

            h_noexp = _FakeHandler("POST", "/export-project", target_dir=tmp_dir)
            with patch.object(
                ProjectExportRunner, "resolve_exporter_dir", return_value=None
            ):
                h_noexp.do_POST()
            self.assertEqual(h_noexp.status_code, 500)

            for ep, payload in (
                ("/git-diff", b'{"files": []}'),
                ("/git-commit", b'{"message": ""}'),
                ("/git-push", b"{}"),
            ):
                h_git_err = _FakeHandler("POST", ep, body=payload, target_dir=tmp_dir)
                h_git_err.do_POST()
                self.assertEqual(h_git_err.status_code, 400)

            h_forbid = _FakeHandler(
                "POST",
                "/run-tests",
                body=b'{"test_runner": "../bad.py"}',
                target_dir=tmp_dir,
            )
            h_forbid.do_POST()
            self.assertEqual(h_forbid.status_code, 403)

            runner_py = Path(tmp_dir) / "ok_runner.py"
            runner_py.write_text(
                "print('Ran 1 test in 0.00s\\nOK')\n", encoding="utf-8"
            )
            h_run_ok = _FakeHandler(
                "POST",
                "/run-tests",
                body=b'{"test_runner": "ok_runner.py"}',
                target_dir=tmp_dir,
            )
            h_run_ok.do_POST()
            self.assertTrue(h_run_ok.response_json()["passed"])

            with patch.object(
                _FakeHandler,
                "_execute_tests_streaming",
                side_effect=subprocess.TimeoutExpired("cmd", 180),
            ):
                h_to = _FakeHandler(
                    "POST",
                    "/run-tests",
                    body=b'{"test_runner": "ok_runner.py"}',
                    target_dir=tmp_dir,
                )
                h_to.do_POST()
                self.assertEqual(h_to.status_code, 504)

    def test_generate_icons_node_runner_and_hosts_coverage(self) -> None:
        """Vérifie generate_icons, run_node_tests sans Node et les gardes watcher/host."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            gen_icons_mod.generate_all_icons(tmp_dir)
            for sz in (16, 48, 128):
                self.assertTrue(
                    (root / "ChromeAI" / "icons" / f"icon{sz}.png").is_file()
                )

            fake_chrome = root / "ChromeAI" / "tests"
            fake_chrome.mkdir(parents=True, exist_ok=True)
            (fake_chrome / "sample.test.js").write_text("// stub\n", encoding="utf-8")
            with patch(
                "clipboard_watcher.test_runner.find_node_binary", return_value=None
            ):
                self.assertEqual(
                    run_node_tests(str(fake_chrome), "ChromeAI"), (0, 0, "")
                )

            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            self.assertEqual(
                asm._strip_redundant_base_prefix("other/file.py"), "other/file.py"
            )

            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
            watcher._root = MagicMock()
            watcher._clear_clipboard_once()
            self.assertFalse(watcher._should_exit_with_browser())

            host = NativeMessagingHost(script_path=str(root / "missing_watch.py"))
            self.assertFalse(host._start_watcher_process({"action": "start"})["ok"])
            self.assertTrue(
                NativeHostInstaller._is_windowsapps_path(
                    r"C:\Users\U\AppData\Local\Microsoft\WindowsApps\python.exe"
                )
            )

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Couverture finale des cas limites de native_host.py et status_server.py."""

import ctypes
import io
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import StatusServer, _StatusRequestHandler


class TestFinalPolishCoverage(unittest.TestCase):
    """Hisse native_host.py et status_server.py au-dessus de 90 % de couverture."""

    def test_native_host_detect_browser_and_error_branches(self) -> None:
        """Vérifie la gestion des erreurs stdio et la lecture nulle dans native_host."""
        host = NativeMessagingHost(script_path="watch_clipboard.py")
        if os.name == "nt":
            with patch.object(
                ctypes.windll.kernel32, "CreateToolhelp32Snapshot", return_value=-1
            ):
                self.assertEqual(host._detect_browser_executable(), "")

        sent_calls: list[dict] = []
        host.read_message = lambda: (_ for _ in ()).throw(RuntimeError("read fail"))  # type: ignore[method-assign]
        host.send_message = lambda p: (_ for _ in ()).throw(OSError("stdout closed"))  # type: ignore[method-assign]
        host.run_once()

        host.read_message = lambda: None  # type: ignore[method-assign]
        host.send_message = sent_calls.append  # type: ignore[method-assign]
        host.run_once()
        self.assertEqual(sent_calls, [])

        with patch(
            "sys.stdin", type("S", (), {"buffer": io.BytesIO(struct.pack("@I", 0))})()
        ):
            self.assertIsNone(host.read_message())

    def test_status_server_remaining_branches(self) -> None:
        """Vérifie les branches secondaires HTTP, Git, warnings et timeout de tests."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir, handler.assembler_ref = tmp_dir, None
            handler.api_token, handler.allowed_origin = "tok", ""
            handler.headers = {
                "X-Watcher-Token": "tok",
                "Origin": "chrome-extension://abc",
            }  # type: ignore[assignment]
            handler.wfile = io.BytesIO()
            handler.send_response = handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]

            self.assertTrue(handler._is_authorized())
            self.assertFalse(handler._is_within_allowed_roots("C:\\x.py", [tmp_dir]))
            handler.log_message("GET %s", "/status")
            StatusServer(host="127.0.0.1", port=0, target_dir=tmp_dir).stop()

            with patch.object(handler, "_find_git_root", return_value=str(root)):
                self.assertFalse(
                    handler._git_commit_and_push(
                        "commit", message="fix: ok", files=["/outside.py"]
                    )[0]
                )
                ok_p, err_p = handler._git_commit_and_push(
                    "push", remote="bad remote!", branch="main"
                )
                self.assertFalse(ok_p)
                self.assertIn("invalides", err_p)

            handler.target_dir = tmp_dir
            warn_msg: str = "sample.py:1: " + "Deprecation" + "Warning: old"
            (root / "warn_runner.py").write_text("print('OK')\n", encoding="utf-8")
            body_w = b'{"test_runner":"warn_runner.py"}'
            handler.path = "/run-tests"
            handler.headers = {
                "X-Watcher-Token": "tok",
                "Content-Length": str(len(body_w)),
            }  # type: ignore[assignment]
            handler.rfile, handler.wfile = io.BytesIO(body_w), io.BytesIO()
            with patch.object(
                handler, "_execute_tests_streaming", return_value=(0, warn_msg, "")
            ):
                handler.do_POST()
                self.assertIn(b'"passed": false', handler.wfile.getvalue())

            (root / "run_all_tests.py").write_text("print('OK')\n", encoding="utf-8")
            body_all = b'{"test_runner":"run_all_tests.py"}'
            handler.headers = {
                "X-Watcher-Token": "tok",
                "Content-Length": str(len(body_all)),
            }  # type: ignore[assignment]
            handler.rfile, handler.wfile = io.BytesIO(body_all), io.BytesIO()
            with patch.object(
                handler, "_execute_tests_streaming", return_value=(0, warn_msg, "")
            ):
                handler.do_POST()
                self.assertIn(b'"passed": true', handler.wfile.getvalue())

            with (
                patch("subprocess.Popen") as m_popen,
                patch("threading.Timer") as m_timer,
                patch("sys.stdout", io.StringIO()),
            ):
                fake_proc = type(
                    "Proc",
                    (),
                    {
                        "stdout": io.StringIO("line1\n"),
                        "wait": lambda self, timeout=10: 0,
                        "kill": lambda self: None,
                    },
                )()
                m_popen.return_value = fake_proc
                m_timer.side_effect = lambda _sec, fn: type(
                    "T",
                    (),
                    {"daemon": True, "start": lambda s: fn(), "cancel": lambda s: None},
                )()
                with self.assertRaises(subprocess.TimeoutExpired):
                    handler._execute_tests_streaming(str(root / "warn_runner.py"))

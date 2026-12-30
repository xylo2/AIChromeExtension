# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests complémentaires pour status_server, native_host et install_native_host."""

import io
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import (
    _QuietThreadingHTTPServer,
    _StatusRequestHandler,
)
from install_native_host import NativeHostInstaller


class TestDeepBranchesPart2(unittest.TestCase):
    """Couvre les branches restantes de resolve_test_runner_path, send_json, native_host et installer."""

    def test_status_server_runner_resolution_and_socket_errors(self) -> None:
        """Vérifie la résolution du lanceur parent et le filtrage des coupures socket."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            child = root / "child"
            child.mkdir()
            parent_runner = root / "custom_parent.py"
            parent_runner.write_text("print('ok')\n", encoding="utf-8")

            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = str(child)
            handler.assembler_ref = None
            handler.api_token = ""
            handler.allowed_origin = ""
            handler.headers = {"Origin": "chrome-extension://abc"}  # type: ignore[assignment]

            self.assertEqual(
                handler._resolve_test_runner_path("custom_parent.py"),
                str(parent_runner.resolve()),
            )
            self.assertIsNone(handler._resolve_test_runner_path("missing_custom.py"))
            self.assertIsNone(handler._resolve_test_runner_path("../outside.py"))

            class _BrokenWfile:
                def write(self, _data: bytes) -> int:
                    raise BrokenPipeError("broken")

            handler.wfile = _BrokenWfile()  # type: ignore[assignment]
            handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]
            handler._send_json(200, {"ok": True})
            handler.do_OPTIONS()

            q_srv = object.__new__(_QuietThreadingHTTPServer)
            super_calls: list[str] = []
            with patch(
                "http.server.ThreadingHTTPServer.handle_error",
                side_effect=lambda *_a: super_calls.append("err"),
            ):
                try:
                    raise BrokenPipeError("client disconnect")
                except BrokenPipeError:
                    q_srv.handle_error(None, ("127.0.0.1", 9999))
                self.assertEqual(super_calls, [])

                try:
                    raise ValueError("other error")
                except ValueError:
                    q_srv.handle_error(None, ("127.0.0.1", 9999))
                self.assertEqual(super_calls, ["err"])

    def test_native_host_and_installer_lookup_paths(self) -> None:
        """Vérifie la recherche Python WindowsApps et les erreurs read_message."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            script_p = root / "watch_clipboard.py"
            script_p.write_text("# stub\n", encoding="utf-8")
            host = NativeMessagingHost(script_path=str(script_p))

            bin_dir = root / "bin"
            bin_dir.mkdir()
            py_in_path = bin_dir / "python.exe"
            py_in_path.write_text("py", encoding="utf-8")

            with (
                patch("os.name", "nt"),
                patch.object(sys, "_base_executable", "", create=True),
                patch.object(
                    sys,
                    "executable",
                    str(root / "Microsoft" / "WindowsApps" / "python.exe"),
                ),
                patch.dict(os.environ, {"PATH": str(bin_dir), "LOCALAPPDATA": tmp_dir}),
            ):
                self.assertEqual(host._resolve_python_executable(), str(py_in_path))
                self.assertEqual(
                    NativeHostInstaller.find_real_windows_python("unused"),
                    str(py_in_path),
                )

            sent: list[dict] = []
            orig_read = host.read_message
            host.read_message = lambda: (_ for _ in ()).throw(
                RuntimeError("stdin broken")
            )  # type: ignore[method-assign]
            host.send_message = sent.append  # type: ignore[method-assign]
            host.run_once()
            self.assertFalse(sent[0]["ok"])
            host.read_message = orig_read  # type: ignore[method-assign]

            bad_json = struct.pack("@I", 4) + b"[12]"
            with patch("sys.stdin", type("S", (), {"buffer": io.BytesIO(bad_json)})()):
                self.assertIsNone(host.read_message())

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests complémentaires pour test_runner, native_host, install_native_host et watcher."""

import io
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.test_runner import parse_v8_coverage_dir, run_node_tests
from clipboard_watcher.watcher import ClipboardWatcher
from install_native_host import NativeHostInstaller


class TestRunnerAndInstallCoverage(unittest.TestCase):
    """Couvre les branches restantes de test_runner, native_host, watcher et status_server."""

    def test_node_runner_and_v8_coverage_edge_cases(self) -> None:
        """Vérifie run_node_tests et parse_v8_coverage_dir sur cas limites."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            empty_chrome = root / "EmptyChrome" / "tests"
            empty_chrome.mkdir(parents=True)
            self.assertEqual(run_node_tests(str(empty_chrome), "Empty"), (0, 0, ""))

            tests_js = root / "ChromeAI" / "tests"
            tests_js.mkdir(parents=True)
            (tests_js / "unit.test.js").write_text("// ok\n", encoding="utf-8")
            self.assertEqual(
                parse_v8_coverage_dir(str(root / "no_cov"), tmp_dir), ([], 0, 0)
            )

            with patch(
                "clipboard_watcher.test_runner.find_node_binary", return_value="node"
            ):
                ok_res = run_node_tests(
                    str(tests_js),
                    "ChromeAI",
                    runner_fn=lambda *_a, **_kw: type(
                        "P", (), {"returncode": 0, "stdout": "ok", "stderr": ""}
                    )(),
                )
                self.assertEqual(ok_res, (1, 0, ""))
                ko_res = run_node_tests(
                    str(tests_js),
                    "ChromeAI",
                    runner_fn=lambda *_a, **_kw: type(
                        "P", (), {"returncode": 1, "stdout": "fail", "stderr": "err"}
                    )(),
                )
                self.assertEqual(ko_res[1], 1)

    def test_native_host_installer_watcher_and_server_export_branches(self) -> None:
        """Vérifie les branches secondaires de NativeMessagingHost, Installer et Watcher."""
        auto_host = NativeMessagingHost()
        self.assertTrue(auto_host.script_path.endswith("watch_clipboard.py"))

        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            custom_script = root / "custom_dir" / "watch_clipboard.py"
            custom_script.parent.mkdir()
            custom_script.write_text("# stub\n", encoding="utf-8")
            custom_host = NativeMessagingHost(script_path=str(custom_script))
            self.assertEqual(custom_host.work_dir, str(root))

            py_dir = root / "pybin"
            py_dir.mkdir()
            pyw_exe, py_console = py_dir / "pythonw.exe", py_dir / "python.exe"
            pyw_exe.write_text("w", encoding="utf-8")
            py_console.write_text("c", encoding="utf-8")
            with (
                patch("os.name", "nt"),
                patch.object(sys, "_base_executable", str(pyw_exe), create=True),
            ):
                self.assertEqual(
                    custom_host._resolve_python_executable(), str(py_console)
                )

            with (
                patch("os.name", "posix"),
                patch("subprocess.Popen", return_value=type("P", (), {"pid": 77})()),
            ):
                res_posix = custom_host._start_watcher_process(
                    {
                        "target_dir": ".",
                        "extra_args": "--verbose",
                        "allowed_origin": "chrome-extension://xyz",
                    }
                )
                self.assertTrue(res_posix["ok"])
                self.assertEqual(res_posix["pid"], 77)

            with patch("sys.stdin", type("S", (), {"buffer": io.BytesIO(b"")})()):
                self.assertIsNone(auto_host.read_message())

            sent_err: list[dict] = []
            auto_host.send_message = sent_err.append  # type: ignore[method-assign]
            with patch(
                "sys.stdin",
                type("S", (), {"buffer": io.BytesIO(struct.pack("@I", 4) + b"{bad")})(),
            ):
                auto_host.run_once()
            self.assertFalse(sent_err[0]["ok"])

            inst = NativeHostInstaller(extension_id="abcdefghijklmnopabcdefghijklmnop")
            inst.project_dir, inst.native_dir, inst.host_script = (
                root,
                root / ".native_host",
                root / "host.py",
            )
            inst.host_script.write_text("# stub\n", encoding="utf-8")
            inst._resolve_console_python = lambda: "/usr/bin/python3"  # type: ignore[method-assign]
            with patch("os.name", "posix"):
                sh_wrapper = inst._create_wrapper()
            manifest = inst._write_manifest(sh_wrapper)
            with patch("pathlib.Path.home", return_value=root / "mac_home"):
                (
                    root
                    / "mac_home"
                    / "Library"
                    / "Application Support"
                    / "Google"
                    / "Chrome"
                ).mkdir(parents=True)
                inst._install_unix(manifest, "Darwin")
            self.assertTrue(manifest.is_file())

            cfg = WatcherConfig(config_path="missing.ini")
            watcher = ClipboardWatcher(
                base_dir=tmp_dir,
                assembler=FileAssembler(base_dir=tmp_dir, config=cfg),
                config=cfg,
            )
            import tkinter as tk

            class _FailingTk:
                def withdraw(self) -> None:
                    pass

                def destroy(self) -> None:
                    pass

                def clipboard_get(self) -> str:
                    raise tk.TclError("locked")

                def clipboard_clear(self) -> None:
                    pass

                def update(self) -> None:
                    pass

            watcher._root = _FailingTk()  # type: ignore[assignment]
            self.assertIsNone(watcher._get_clipboard_text(retries=2))
            with patch("os.name", "posix"):
                watcher._clear_clipboard_once()
            watcher._should_exit_with_browser = lambda: True  # type: ignore[method-assign]
            with patch("tkinter.Tk", return_value=_FailingTk()):
                watcher.start()
            self.assertIsNotNone(watcher._root)

            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = str(root / "proj")
            os.makedirs(handler.target_dir, exist_ok=True)
            with patch(
                "subprocess.run",
                return_value=type(
                    "R", (), {"returncode": 1, "stdout": "", "stderr": "boom"}
                )(),
            ):
                ok_e, _, err_e, _ = handler._run_project_export()
                self.assertFalse(ok_e)
                self.assertIn("boom", err_e)

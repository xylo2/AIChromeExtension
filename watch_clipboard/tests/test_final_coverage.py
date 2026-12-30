# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Couverture finale de install_native_host, native_host, status_server, watcher et watch_clipboard."""

import io
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
import clipboard_watcher.native_host as native_host_mod
from clipboard_watcher.status_server import StatusServer, _StatusRequestHandler
from clipboard_watcher.watcher import ClipboardWatcher
from install_native_host import NativeHostInstaller
import watch_clipboard as watch_cli_mod


class TestFinalCoverage(unittest.TestCase):
    """Couvre les branches restantes de install_native_host, native_host, status_server et watcher."""

    def test_watch_clipboard_cli_and_installer_branches(self) -> None:
        """Vérifie le parsing CLI de watch_clipboard et la recherche Python sous Windows."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            started_dirs: list[str] = []
            argv_watch = [
                "watch_clipboard.py",
                "--dir",
                tmp_dir,
                "--interval",
                "0.2",
                "--port",
                "0",
                "--no-clear",
                "--api-token",
                "tok123",
                "--allowed-origin",
                "chrome-extension://abc",
            ]
            with (
                patch.object(sys, "argv", argv_watch),
                patch.object(
                    ClipboardWatcher,
                    "start",
                    side_effect=lambda self: started_dirs.append(self.base_dir),
                    autospec=True,
                ),
            ):
                watch_cli_mod.main()
            self.assertEqual(started_dirs, [tmp_dir])
            self.assertEqual(len(started_dirs), 1)

            py_dir = root / "py"
            py_dir.mkdir()
            (py_dir / "pythonw.exe").write_text("w", encoding="utf-8")
            real_py = py_dir / "python.exe"
            real_py.write_text("c", encoding="utf-8")

            with patch.object(
                sys, "_base_executable", str(py_dir / "pythonw.exe"), create=True
            ):
                res_pyw = NativeHostInstaller.find_real_windows_python("unused")
                self.assertEqual(res_pyw, str(real_py))
                self.assertTrue(res_pyw.endswith("python.exe"))

            with (
                patch.object(sys, "_base_executable", "", create=True),
                patch.dict(os.environ, {"PATH": ""}),
            ):
                with patch("glob.glob", return_value=[str(real_py)]):
                    res_glob = NativeHostInstaller.find_real_windows_python(
                        r"C:\Microsoft\WindowsApps\python.exe"
                    )
                    self.assertEqual(res_glob, str(real_py))
                    self.assertTrue(os.path.isfile(res_glob))

    def test_installer_windows_registry_and_native_host_stdio(self) -> None:
        """Vérifie l'installation registre Windows et les actions stdio de native_host."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            inst = NativeHostInstaller(extension_id="abcdefghijklmnopabcdefghijklmnop")
            inst.project_dir, inst.native_dir, inst.host_script = (
                root,
                root / ".native_host",
                root / "host.py",
            )
            inst.host_script.write_text("# stub\n", encoding="utf-8")
            inst._resolve_console_python = lambda: (
                r"C:\Microsoft\WindowsApps\python.exe"
            )  # type: ignore[method-assign]
            with patch("os.name", "nt"):
                self.assertIn(
                    "python -B", inst._create_wrapper().read_text(encoding="utf-8")
                )
            fake_winreg = types.SimpleNamespace(
                HKEY_CURRENT_USER=1,
                HKEY_LOCAL_MACHINE=2,
                KEY_WRITE=1,
                KEY_WOW64_64KEY=2,
                KEY_WOW64_32KEY=4,
                REG_SZ=1,
                CreateKeyEx=lambda *_a, **_kw: (_ for _ in ()).throw(
                    PermissionError("denied")
                ),
                SetValueEx=lambda *a, **kw: None,
            )
            with (
                patch.dict(sys.modules, {"winreg": fake_winreg}),
                patch("platform.system", return_value="Windows"),
            ):
                inst.install()
            self.assertTrue((inst.native_dir / f"{inst.HOST_NAME}.json").is_file())

            host = NativeMessagingHost(script_path=str(root / "host.py"))
            with patch("os.name", "posix"):
                self.assertEqual(host._resolve_python_executable(), sys.executable)
            for action_msg in (
                b'{"action":"ping"}',
                b'{"action":"status","port":19999}',
                b'{"action":"unknown"}',
            ):
                stdin_ok = type(
                    "S",
                    (),
                    {
                        "buffer": io.BytesIO(
                            struct.pack("@I", len(action_msg)) + action_msg
                        )
                    },
                )()
                stdout_ok = type("S", (), {"buffer": io.BytesIO()})()
                with patch("sys.stdin", stdin_ok), patch("sys.stdout", stdout_ok):
                    host.run_once()
                self.assertIn(
                    "ok", json.loads(stdout_ok.buffer.getvalue()[4:].decode("utf-8"))
                )

            once_calls: list[bool] = []
            with patch.object(
                NativeMessagingHost,
                "run_once",
                side_effect=lambda: once_calls.append(True),
            ):
                native_host_mod.main()
            self.assertEqual(once_calls, [True])
            self.assertEqual(len(once_calls), 1)

    def test_status_server_and_watcher_remaining_branches(self) -> None:
        """Vérifie les erreurs HTTP, /shutdown, port occupé et récupération Tk du watcher."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir, handler.assembler_ref = tmp_dir, None
            handler.api_token = handler.allowed_origin = ""
            handler.headers = {"Content-Length": "invalid"}  # type: ignore[assignment]
            handler.rfile, handler.wfile = io.BytesIO(b""), io.BytesIO()
            handler.send_response = handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]
            self.assertEqual(handler._read_json_body(), {})
            self.assertFalse(handler._is_within_allowed_roots("C:\\x.py", ["D:\\"]))
            self.assertFalse(handler._read_saved_file_from_header("/abs/path.py")[0])
            self.assertFalse(
                handler._read_saved_file_from_header("/abs/part.py | 1/2")[0]
            )
            with patch(
                "subprocess.run",
                return_value=type(
                    "R",
                    (),
                    {"returncode": 0, "stdout": "missing.txt|0\n", "stderr": ""},
                )(),
            ):
                self.assertFalse(handler._run_project_export()[0])
            timers_started: list[bool] = []
            with patch(
                "threading.Timer",
                side_effect=lambda _d, _fn: type(
                    "T", (), {"start": lambda s: timers_started.append(True)}
                )(),
            ):
                handler.path, handler.wfile = "/shutdown", io.BytesIO()
                handler.do_POST()
            self.assertEqual(timers_started, [True])
            srv = StatusServer(host="127.0.0.1", port=18765, target_dir=tmp_dir)
            with patch(
                "clipboard_watcher.status_server._QuietThreadingHTTPServer",
                side_effect=OSError("in use"),
            ):
                self.assertFalse(srv.start())
            cfg = WatcherConfig(config_path="missing.ini")
            cfg.poll_interval = 0.001
            watcher = ClipboardWatcher(
                base_dir=tmp_dir,
                assembler=FileAssembler(base_dir=tmp_dir, config=cfg),
                config=cfg,
            )
            import tkinter as tk

            items_iter = iter(["", "same", KeyboardInterrupt()])

            class _FakeTk:
                def withdraw(self) -> None:
                    pass

                def destroy(self) -> None:
                    pass

                def clipboard_clear(self) -> None:
                    raise tk.TclError("busy")

                def clipboard_get(self) -> str:
                    val = next(items_iter, KeyboardInterrupt())
                    if isinstance(val, BaseException):
                        raise val
                    return str(val)

            watcher._root = _FakeTk()  # type: ignore[assignment]
            with patch("os.name", "posix"):
                self.assertIsNone(watcher._get_win32_sequence_number())
                watcher._clear_clipboard_once()
                self.assertFalse(watcher._should_exit_with_browser())
            seqs = iter([1, 1, 2, 3, 4])
            watcher._get_win32_sequence_number = lambda: next(seqs, 99)  # type: ignore[method-assign]
            with (
                patch("tkinter.Tk", return_value=_FakeTk()),
                patch.object(watcher, "_poll_loop", side_effect=KeyboardInterrupt),
            ):
                watcher.start()
            self.assertIsNotNone(watcher._root)

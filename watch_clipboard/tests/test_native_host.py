# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires de NativeMessagingHost (stdio, jeton, dossiers et Toolhelp32)."""

import ctypes
import io
import json
import os
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch
from clipboard_watcher.native_host import NativeMessagingHost
from install_native_host import NativeHostInstaller
import watch_clipboard as wc_mod


class TestNativeMessagingHost(unittest.TestCase):
    """Vérifie le protocole Native Messaging, le jeton de session, le listage des sous-dossiers et Win32."""

    def test_work_dir_resolution_and_command_building(self) -> None:
        """Vérifie la résolution de work_dir, la ligne de commande et le jeton de session."""
        with tempfile.TemporaryDirectory() as tmp_root:
            script_dir: str = os.path.join(tmp_root, "tools", "watch_clipboard")
            script_path: str = os.path.join(script_dir, "watch_clipboard.py")
            os.makedirs(script_dir, exist_ok=True)
            with open(script_path, "w", encoding="utf-8") as f:
                f.write("# stub\n")

            host: NativeMessagingHost = NativeMessagingHost(script_path=script_path)
            self.assertEqual(host.work_dir, os.path.abspath(tmp_root))

            cmd = host._build_command(target_dir="Médical\\", extra_args="--verbose")
            self.assertEqual(cmd[-2:], ["Médical", "--verbose"])

            host._save_session_token("tok-sync-999")
            with patch.dict(os.environ, {"WATCH_CLIPBOARD_TOKEN": ""}):
                self.assertEqual(host._load_session_token(), "tok-sync-999")
                with patch.object(wc_mod, "_SCRIPT_DIR", script_dir):
                    self.assertEqual(
                        wc_mod._resolve_default_api_token(None), "tok-sync-999"
                    )

    def test_list_workspace_folders_and_protocol_action(self) -> None:
        """Vérifie list_workspace_folders et l'action list_folders via stdin/stdout."""
        with tempfile.TemporaryDirectory() as tmp_root:
            root = Path(tmp_root)
            (root / "tools").mkdir()
            (root / "AlphaProj").mkdir()
            (root / ".git").mkdir()
            (root / "__pycache__").mkdir()
            (root / "readme.txt").write_text("hi", encoding="utf-8")

            host = NativeMessagingHost(
                script_path=str(
                    root / "tools" / "watch_clipboard" / "watch_clipboard.py"
                )
            )
            res_ok = host.list_workspace_folders(str(root))
            self.assertTrue(res_ok["ok"])
            self.assertEqual(res_ok["folders"], ["AlphaProj", "tools"])

            res_missing = host.list_workspace_folders(str(root / "inexistant"))
            self.assertFalse(res_missing["ok"])
            self.assertEqual(res_missing["folders"], [])

            raw_in = json.dumps(
                {"action": "list_folders", "root_dir": str(root)}
            ).encode("utf-8")
            stdin_buf = type(
                "S", (), {"buffer": io.BytesIO(struct.pack("@I", len(raw_in)) + raw_in)}
            )()
            stdout_buf = type("S", (), {"buffer": io.BytesIO()})()
            with patch("sys.stdin", stdin_buf), patch("sys.stdout", stdout_buf):
                host.run_once()
            out_bytes = stdout_buf.buffer.getvalue()
            out_len = struct.unpack("@I", out_bytes[:4])[0]
            decoded = json.loads(out_bytes[4 : 4 + out_len].decode("utf-8"))
            self.assertEqual(decoded["folders"], ["AlphaProj", "tools"])

    def test_find_real_windows_python_prefers_local_venv(self) -> None:
        """Vérifie que find_real_windows_python privilégie le .venv local."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            proj_dir: Path = Path(tmp_dir) / "watch_clipboard"
            venv_py: Path = proj_dir / ".venv" / "Scripts" / "python.exe"
            venv_py.parent.mkdir(parents=True, exist_ok=True)
            venv_py.write_text("real_venv", encoding="utf-8")
            fake_store_py: str = os.path.join(
                tmp_dir, "Microsoft", "WindowsApps", "python.exe"
            )
            resolved: str = NativeHostInstaller.find_real_windows_python(
                fake_store_py, project_dir=proj_dir
            )
            self.assertEqual(
                os.path.normcase(resolved), os.path.normcase(str(venv_py.resolve()))
            )

    def test_read_and_send_message_protocol(self) -> None:
        """Vérifie l'action get_token et le cadrage binaire 4 octets stdio."""
        host: NativeMessagingHost = NativeMessagingHost(
            script_path="watch_clipboard.py"
        )
        host._load_session_token = lambda: "cached-tok"  # type: ignore[method-assign]
        raw_payload: bytes = json.dumps({"action": "get_token"}).encode("utf-8")
        packed_in: bytes = struct.pack("@I", len(raw_payload)) + raw_payload
        fake_stdin = type("FakeStdin", (), {"buffer": io.BytesIO(packed_in)})()
        fake_stdout = type("FakeStdout", (), {"buffer": io.BytesIO()})()
        with patch("sys.stdin", fake_stdin), patch("sys.stdout", fake_stdout):
            host.run_once()
            out_bytes: bytes = fake_stdout.buffer.getvalue()
            out_len: int = next(iter(struct.unpack("@I", out_bytes[:4])), 0)
            self.assertEqual(out_len, len(out_bytes) - 4)
            self.assertEqual(
                json.loads(out_bytes[4 : 4 + out_len].decode("utf-8")),
                {"ok": True, "api_token": "cached-tok"},
            )

    @unittest.skipUnless(os.name == "nt", "Test spécifique à l'API Toolhelp32 Windows")
    def test_detect_browser_executable_deep_tree_and_no_fallback(self) -> None:
        """Vérifie la remontée Toolhelp32 profonde jusqu'au navigateur parent."""
        host: NativeMessagingHost = NativeMessagingHost(
            script_path="watch_clipboard.py"
        )
        chain_edge = [
            (100, 90, "python.exe"),
            (90, 80, "cmd.exe"),
            (80, 70, "conhost.exe"),
            (70, 60, "sub1.exe"),
            (60, 50, "sub2.exe"),
            (50, 40, "sub3.exe"),
            (40, 30, "sub4.exe"),
            (30, 10, "msedge.exe"),
        ]

        def make_fake_kernel32(entries: list[tuple[int, int, str]]) -> object:
            state: dict[str, object] = {"iter": None}

            class FakeKernel32:
                def CreateToolhelp32Snapshot(self, _flags: int, _pid: int) -> int:
                    return 1234

                def Process32FirstW(self, _snap: int, entry_ptr: object) -> bool:
                    state["iter"] = iter(entries)
                    item = next(state["iter"], None)  # type: ignore[arg-type]
                    if item is None:
                        return False
                    self._fill(entry_ptr, item)
                    return True

                def Process32NextW(self, _snap: int, entry_ptr: object) -> bool:
                    item = next(state["iter"], None)  # type: ignore[arg-type]
                    if item is None:
                        return False
                    self._fill(entry_ptr, item)
                    return True

                def _fill(self, entry_ptr: object, item: tuple[int, int, str]) -> None:
                    pid, ppid, exe_name = item
                    obj = type(entry_ptr._obj).from_address(
                        ctypes.addressof(entry_ptr._obj)
                    )  # type: ignore[attr-defined]
                    obj.th32ProcessID, obj.th32ParentProcessID, obj.szExeFile = (
                        pid,
                        ppid,
                        exe_name,
                    )

                def CloseHandle(self, _snap: int) -> bool:
                    return True

            return FakeKernel32()

        with (
            patch("os.getpid", return_value=100),
            patch.object(ctypes.windll, "kernel32", make_fake_kernel32(chain_edge)),
        ):
            self.assertEqual(host._detect_browser_executable(), "msedge.exe")
            self.assertTrue(host._detect_browser_executable().endswith(".exe"))
        with (
            patch("os.getpid", return_value=200),
            patch.object(
                ctypes.windll,
                "kernel32",
                make_fake_kernel32(
                    [(200, 150, "python.exe"), (150, 1, "explorer.exe")]
                ),
            ),
        ):
            self.assertEqual(host._detect_browser_executable(), "")
            self.assertFalse(bool(host._detect_browser_executable()))

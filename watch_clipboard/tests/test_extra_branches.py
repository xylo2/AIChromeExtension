# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests complémentaires pour native_host.py, status_server.py et find_node_binary."""

import io
import os
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.test_runner import find_node_binary


class TestExtraBranches(unittest.TestCase):
    """Couvre les branches secondaires de native_host, status_server et test_runner."""

    def test_find_node_binary_adjacent_to_python_executable(self) -> None:
        """Vérifie la détection de node.exe à côté de sys.executable."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            fake_py_dir = root / "py_install"
            fake_py_dir.mkdir()
            fake_py = fake_py_dir / "python.exe"
            fake_node = fake_py_dir / "node.exe"
            fake_py.write_text("py", encoding="utf-8")
            fake_node.write_text("node", encoding="utf-8")
            with patch.object(sys, "executable", str(fake_py)):
                self.assertEqual(find_node_binary(root / "sub"), str(fake_node))

    def test_native_host_glob_which_and_truncated_body(self) -> None:
        """Vérifie le repli glob/which et la lecture tronquée dans native_host."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            host = NativeMessagingHost(script_path=str(root / "watch_clipboard.py"))

            glob_py = root / "glob_python.exe"
            glob_py.write_text("py", encoding="utf-8")
            with (
                patch("os.name", "nt"),
                patch.object(sys, "_base_executable", "", create=True),
                patch.object(
                    sys,
                    "executable",
                    str(root / "Microsoft" / "WindowsApps" / "python.exe"),
                ),
                patch.dict(os.environ, {"PATH": "", "LOCALAPPDATA": tmp_dir}),
            ):
                with patch("glob.glob", return_value=[str(glob_py)]):
                    res_glob = host._resolve_python_executable()
                    self.assertEqual(res_glob, str(glob_py))
                    self.assertTrue(res_glob.endswith("glob_python.exe"))
                with (
                    patch("glob.glob", return_value=[]),
                    patch("shutil.which", return_value="C:\\bin\\python.exe"),
                ):
                    res_which = host._resolve_python_executable()
                    self.assertEqual(res_which, "C:\\bin\\python.exe")
                    self.assertTrue(res_which.endswith("python.exe"))

            trunc_in = type(
                "S", (), {"buffer": io.BytesIO(struct.pack("@I", 20) + b"abc")}
            )()
            with patch("sys.stdin", trunc_in):
                msg = host.read_message()
                self.assertIsNone(msg)
                self.assertEqual(trunc_in.buffer.tell(), 7)
                self.assertFalse(bool(msg))

    def test_status_server_misc_error_branches(self) -> None:
        """Vérifie les erreurs de lecture d'en-tête et d'action Git inconnue."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = tmp_dir
            handler.assembler_ref = None

            ok_h, _, err_h = handler._read_saved_file_from_header("   ")
            self.assertFalse(ok_h)
            self.assertIn("vide", err_h)

            self.assertEqual(
                _StatusRequestHandler._format_git_push_error("simple error line"),
                "simple error line",
            )

            with patch.object(handler, "_find_git_root", return_value=tmp_dir):
                ok_act, err_act = handler._git_commit_and_push("unknown_action")
                self.assertFalse(ok_act)
                self.assertIn("inconnue", err_act)

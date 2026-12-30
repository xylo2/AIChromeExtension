# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour les correctifs mémoire, démarrage et Win32 (#2, #3, #4)."""

import os
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.activity_log import GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import StatusServer
from clipboard_watcher.test_runner_api import LiveTestManager
from clipboard_watcher.watcher import ClipboardWatcher
from clipboard_watcher import win32_clipboard


class TestDaemonResilienceFixes(unittest.TestCase):
    """Vérifie le bornage LRU des caches, l'arrêt propre StatusServer et GlobalFree Win32."""

    def test_header_counts_and_project_states_are_bounded_lru(self) -> None:
        """Vérifie le plafond MAX_HEADER_COUNTS et la purge LRU des états tests/build."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            asm.MAX_HEADER_COUNTS = 5
            for idx in range(8):
                asm._record_processed_header(f"mod_{idx}.py")
            self.assertEqual(len(asm.processed_header_counts), 5)
            self.assertNotIn("mod_0.py", asm.processed_header_counts)
            self.assertIn("mod_7.py", asm.processed_header_counts)

            mgr = LiveTestManager()
            mgr.MAX_CACHED_PROJECTS = 3
            mgr._state_for("running_proj")["running"] = True
            for p_idx in range(5):
                mgr._state_for(f"idle_{p_idx}")
            self.assertEqual(len(mgr._states), 3)
            self.assertIn("running_proj", mgr._states)

            PackageBuildRunner._states.clear()
            for p_idx in range(10):
                PackageBuildRunner._state_for(f"bld_{p_idx}")
            self.assertEqual(
                len(PackageBuildRunner._states), PackageBuildRunner.MAX_CACHED_PROJECTS
            )
            PackageBuildRunner._states.clear()

    def test_watcher_start_handles_makedirs_oserror_and_server_stop_resilience(
        self,
    ) -> None:
        """Vérifie la sortie propre sur OSError au démarrage et le nettoyage StatusServer.stop."""
        GLOBAL_ACTIVITY_LOG.clear()
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
            with patch("os.makedirs", side_effect=PermissionError("accès refusé")):
                watcher.start()
            entries = GLOBAL_ACTIVITY_LOG.get_entries()
            self.assertTrue(
                any("Répertoire cible inaccessible" in e["message"] for e in entries)
            )

            closed: list[bool] = []

            class _FailingShutdownHttpd:
                def shutdown(self) -> None:
                    raise RuntimeError("shutdown fail")

                def server_close(self) -> None:
                    closed.append(True)

            srv = StatusServer(host="127.0.0.1", port=0, target_dir=tmp_dir)
            srv._httpd = _FailingShutdownHttpd()  # type: ignore[assignment]
            srv.stop()
            self.assertIsNone(srv._httpd)
            self.assertEqual(closed, [True])

    @unittest.skipUnless(os.name == "nt", "Test spécifique Win32")
    def test_win32_write_frees_global_memory_on_memmove_error(self) -> None:
        """Vérifie GlobalUnlock et GlobalFree si memmove lève une exception."""
        events: list[str] = []

        class _FakeUser32:
            def OpenClipboard(self, _hwnd: object) -> bool:
                return True

            def EmptyClipboard(self) -> bool:
                return True

            def CloseClipboard(self) -> bool:
                events.append("close")
                return True

        class _FakeKernel32:
            def GlobalAlloc(self, _flags: int, _size: int) -> int:
                return 999

            def GlobalLock(self, _h: int) -> int:
                return 12345

            def GlobalUnlock(self, h: int) -> bool:
                events.append(f"unlock:{h}")
                return True

            def GlobalFree(self, h: int) -> int:
                events.append(f"free:{h}")
                return 0

        with (
            patch.object(
                win32_clipboard,
                "_configure_win32_types",
                return_value=(_FakeUser32(), _FakeKernel32()),
            ),
            patch("ctypes.memmove", side_effect=RuntimeError("copy fail")),
        ):
            ok = win32_clipboard.write_win32_clipboard_text("hello")
            self.assertFalse(ok)
            self.assertEqual(events, ["unlock:999", "free:999", "close"])

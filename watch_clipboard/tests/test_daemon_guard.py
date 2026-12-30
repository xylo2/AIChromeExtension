# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour daemon_guard, verrou d'instance, backoff et concurrence."""

import os
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.daemon_guard import (
    InstanceLock,
    append_daemon_error,
    is_instance_locked,
)
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.syntax_checker import SyntaxChecker
from clipboard_watcher.watcher import ClipboardWatcher
from clipboard_watcher.win32_process_helper import kill_stale_watcher_processes


class TestDaemonGuardAndBackoff(unittest.TestCase):
    """Vérifie le verrou exclusif OS, la rotation des logs, le backoff et la concurrence."""

    def test_instance_lock_prevents_concurrent_daemon_and_rotates_log(self) -> None:
        """Un second InstanceLock ou NativeMessagingHost ne relance pas si verrou actif."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            lock_path: str = os.path.join(tmp_dir, ".native_host", "watcher_18765.lock")
            lock1 = InstanceLock(lock_path)
            lock2 = InstanceLock(lock_path)
            self.assertTrue(lock1.acquire())
            self.assertTrue(is_instance_locked(lock_path))
            self.assertFalse(lock2.acquire())

            script_p: str = os.path.join(tmp_dir, "watch_clipboard.py")
            with open(script_p, "w", encoding="utf-8") as f_s:
                f_s.write("# stub\n")
            host = NativeMessagingHost(script_path=script_p)
            host.lock_file_path = lock_path
            host._save_session_token("tok-active")
            with patch(
                "clipboard_watcher.native_host.spawn_detached_watcher"
            ) as m_spawn:
                res = host._start_watcher_process({"target_dir": tmp_dir})
                self.assertTrue(res["ok"])
                self.assertTrue(res["already_running"])
                m_spawn.assert_not_called()

            lock1.release()
            self.assertFalse(is_instance_locked(lock_path))

            log_path: str = os.path.join(
                tmp_dir, ".native_host", "watch_clipboard_stderr.log"
            )
            append_daemon_error(log_path, "TEST_ERR", "x" * 2048)
            from clipboard_watcher.daemon_guard import rotate_log_if_oversized

            rotate_log_if_oversized(log_path, max_bytes=512)
            self.assertTrue(os.path.isfile(f"{log_path}.1"))

    def test_watcher_idle_backoff_and_locked_clipboard_sequence_advance(self) -> None:
        """Vérifie le ralentissement au repos (0.5s) et la sortie de boucle sur presse-papiers verrouillé."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            cfg.poll_interval = 0.05
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
            watcher._root = None
            watcher._backend.use_win32 = True

            watcher._last_activity_at = time.monotonic() - 10.0
            self.assertEqual(
                watcher._compute_poll_delay(), watcher.IDLE_MAX_INTERVAL_SEC
            )

            watcher._get_win32_sequence_number = lambda: 77  # type: ignore[method-assign]
            watcher._get_clipboard_text = lambda retries=4: None  # type: ignore[method-assign]
            _, _, pending_seq, delay1 = watcher._poll_once("", "", None)
            self.assertEqual(pending_seq, 77)
            self.assertEqual(delay1, 0.08)

            _, _, pending_seq2, _ = watcher._poll_once("", "", pending_seq)
            self.assertIsNone(pending_seq2)
            self.assertEqual(watcher._last_seq_num, 77)

    def test_browser_unknown_does_not_auto_exit_and_assembler_is_threadsafe(
        self,
    ) -> None:
        """Ne quitte pas si aucun navigateur n'a été vu au démarrage et protège FileAssembler par RLock."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            cfg.auto_exit_on_browser_close = True
            cfg.browser_close_timeout_sec = 5.0
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)

            with patch.dict(
                os.environ,
                {
                    "WATCH_CLIPBOARD_LAUNCHED_BY": "extension",
                    "WATCH_CLIPBOARD_BROWSER_EXE": "",
                },
            ):
                watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
                watcher._started_at = 0.0
                watcher._last_browser_check = 0.0
                watcher._is_process_running = lambda _p: False  # type: ignore[method-assign]
                self.assertFalse(watcher._should_exit_with_browser())

            errors: list[Exception] = []

            def _worker(idx: int) -> None:
                try:
                    asm.process_text(
                        f"=== FILE_PART: concurrent.py | {idx}/4 ===\nline_{idx} = {idx}\n"
                    )
                except Exception as exc:
                    errors.append(exc)

            threads = [threading.Thread(target=_worker, args=(i,)) for i in range(1, 5)]
            for th in threads:
                th.start()
            for th in threads:
                th.join()
            self.assertEqual(errors, [])
            self.assertTrue(os.path.isfile(os.path.join(tmp_dir, "concurrent.py")))

            with (
                patch("clipboard_watcher.win32_process_helper.os.name", "nt"),
                patch.dict(os.environ, {"WATCH_CLIPBOARD_SKIP_STOP": "0"}),
                patch("clipboard_watcher.win32_process_helper.subprocess.run") as m_ps,
            ):
                kill_stale_watcher_processes(port=19888)
                ps_arg: str = m_ps.call_args.args[0][4]
                self.assertIn("*--port 19888*", ps_arg)

    def test_watcher_survives_io_errors_broken_pipe_and_corrupt_part_bytes(
        self,
    ) -> None:
        """Vérifie la survie sur PermissionError disque, BrokenPipeError stdout et .partN binaire."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)

            with patch("builtins.print", side_effect=BrokenPipeError("pipe fermé")):
                SyntaxChecker._safe_print("message test pipe fermé")

            with patch.object(
                asm, "process_text", side_effect=PermissionError("fichier verrouillé")
            ):
                payload: str = "=== FILE: locked_target.py ===\nX = 1\n"
                last_seen, saved = watcher._handle_clipboard_text(
                    payload, "", "user_clip"
                )
                self.assertEqual(last_seen, payload)
                self.assertEqual(saved, "user_clip")

            part1_path: str = os.path.join(asm.temp_dir, "corrupt_part.py.part1")
            os.makedirs(os.path.dirname(part1_path), exist_ok=True)
            with open(part1_path, "wb") as f_bin:
                f_bin.write(b"A = '\xff\xfe'\n")
            asm.process_text("=== FILE_PART: corrupt_part.py | 2/2 ===\nB = 2\n")
            self.assertTrue(os.path.isfile(os.path.join(tmp_dir, "corrupt_part.py")))

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires de ClipboardWatcher (fermeture navigateur et récupération Tk)."""

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.watcher import ClipboardWatcher


class TestClipboardWatcher(unittest.TestCase):
    """Vérifie l'arrêt différé avec le navigateur et la récupération Tk du presse-papiers."""

    def test_auto_exit_on_browser_close_logic(self) -> None:
        """Vérifie le délai configurable et l'isolation console vs extension."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="non_existent.ini")
            cfg.auto_exit_on_browser_close = True
            cfg.browser_close_timeout_sec = 60.0
            assembler = FileAssembler(base_dir=tmp_dir, config=cfg)

            with patch.dict(os.environ, {"WATCH_CLIPBOARD_LAUNCHED_BY": "", "WATCH_CLIPBOARD_BROWSER_EXE": "chrome.exe"}):
                watcher_cli = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)
                watcher_cli._started_at = 0.0
                watcher_cli._last_browser_check = 0.0
                watcher_cli._is_process_running = lambda _p: False  # type: ignore[method-assign]
                self.assertFalse(watcher_cli._should_exit_with_browser())

            with patch.dict(
                os.environ,
                {
                    "WATCH_CLIPBOARD_LAUNCHED_BY": "extension",
                    "WATCH_CLIPBOARD_BROWSER_EXE": "chrome.exe",
                    "WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT": "10",
                },
            ):
                watcher_browser = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)
                watcher_browser._is_process_running = lambda _p: False  # type: ignore[method-assign]
                self.assertFalse(watcher_browser._should_exit_with_browser())

                watcher_browser._started_at = 0.0
                watcher_browser._last_browser_check = 0.0
                watcher_browser._is_process_running = lambda _p: True  # type: ignore[method-assign]
                self.assertFalse(watcher_browser._should_exit_with_browser())

                watcher_browser._last_browser_check = 0.0
                watcher_browser._is_process_running = lambda _p: False  # type: ignore[method-assign]
                self.assertFalse(watcher_browser._should_exit_with_browser())
                self.assertIsNotNone(watcher_browser._browser_missing_since)

                watcher_browser._last_browser_check = 0.0
                watcher_browser._browser_missing_since = 0.0
                self.assertTrue(watcher_browser._should_exit_with_browser())
    def test_get_clipboard_text_handles_empty_selection_and_tk_recovery(self) -> None:
        """Vérifie la gestion des sélections vides et la recréation Tk en cas de gel."""
        import tkinter as tk

        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="non_existent.ini")
            assembler = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)
            calls: list[str] = []

            class _StubTk:
                def __init__(self, items: list[object]) -> None:
                    self._iter = iter(items)

                def clipboard_get(self) -> str:
                    calls.append("get")
                    val = next(self._iter)
                    if isinstance(val, BaseException):
                        raise val
                    return str(val)

                def update_idletasks(self) -> None:
                    raise tk.TclError("frozen")

            watcher._root = _StubTk([tk.TclError("CLIPBOARD selection doesn't exist")])  # type: ignore[assignment]
            self.assertEqual(watcher._get_clipboard_text(retries=3), "")
            self.assertEqual(len(calls), 1)

            calls.clear()
            watcher._root = _StubTk([tk.TclError("Unable to open clipboard"), "=== FILE: a.py ===\nx = 1"])  # type: ignore[assignment]
            self.assertEqual(watcher._get_clipboard_text(retries=3), "=== FILE: a.py ===\nx = 1")
            self.assertEqual(len(calls), 2)

            recreate_calls: list[bool] = []
            watcher._recreate_tk_root = lambda: recreate_calls.append(True)  # type: ignore[method-assign]
            watcher._pump_tk_events()
            self.assertEqual(recreate_calls, [True])

            watcher._root = None
            watcher._last_seq_num = 10
            watcher._get_win32_sequence_number = lambda: 11  # type: ignore[method-assign]
            watcher._get_clipboard_text = lambda retries=3: ""  # type: ignore[method-assign]
            _, _, empty_seq, delay = watcher._poll_once("prev", "prev", None)
            self.assertEqual(empty_seq, 11)
            self.assertEqual(delay, 0.05)

            script_p = Path(tmp_dir) / "watch_clipboard.py"
            script_p.write_text("# stub\n", encoding="utf-8")
            host = NativeMessagingHost(script_path=str(script_p))
            host._stop_existing_instance = lambda _port=18765: None  # type: ignore[method-assign]
            with patch("subprocess.Popen", return_value=type("P", (), {"pid": 55})()):
                res = host._start_watcher_process({"target_dir": "."})
                self.assertEqual(res["pid"], 55)
            self.assertTrue(Path(host.stderr_log_path).is_file())


if __name__ == "__main__":
    unittest.main()

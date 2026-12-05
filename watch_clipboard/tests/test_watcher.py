# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.watcher import ClipboardWatcher


class TestClipboardWatcher(unittest.TestCase):
    """
    Tests unitaires vérifiant l'arrêt automatique lors de la fermeture du navigateur,
    le délai de grâce au démarrage et la lecture résiliente du presse-papiers.
    """

    def test_auto_exit_on_browser_close_logic(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="non_existent.ini")
            cfg.auto_exit_on_browser_close = True
            assembler = FileAssembler(base_dir=tmp_dir, config=cfg)

            with patch.dict(os.environ, {"WATCH_CLIPBOARD_BROWSER_EXE": ""}):
                watcher_cli = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)
                self.assertFalse(watcher_cli._should_exit_with_browser())

            with patch.dict(os.environ, {"WATCH_CLIPBOARD_BROWSER_EXE": "chrome.exe"}):
                watcher_browser = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)
                with patch.object(watcher_browser, "_is_process_running", return_value=False):
                    self.assertFalse(watcher_browser._should_exit_with_browser())

                watcher_browser._started_at = 0.0
                watcher_browser._last_browser_check = 0.0
                with patch.object(watcher_browser, "_is_process_running", return_value=True):
                    self.assertFalse(watcher_browser._should_exit_with_browser())

                watcher_browser._last_browser_check = 0.0
                with patch.object(watcher_browser, "_is_process_running", return_value=False):
                    self.assertTrue(watcher_browser._should_exit_with_browser())
    def test_get_clipboard_text_handles_empty_selection_and_tk_recovery(self) -> None:
        import tkinter as tk

        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="non_existent.ini")
            assembler = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=assembler, config=cfg)

            mock_root = MagicMock()
            watcher._root = mock_root

            mock_root.clipboard_get.side_effect = tk.TclError("CLIPBOARD selection doesn't exist")
            self.assertEqual(watcher._get_clipboard_text(retries=3), "")
            self.assertEqual(mock_root.clipboard_get.call_count, 1)

            mock_root.clipboard_get.reset_mock()
            mock_root.clipboard_get.side_effect = [
                tk.TclError("Unable to open clipboard"),
                "=== FILE: a.py ===\nx = 1",
            ]
            result = watcher._get_clipboard_text(retries=3)
            self.assertEqual(result, "=== FILE: a.py ===\nx = 1")
            self.assertEqual(mock_root.clipboard_get.call_count, 2)

            mock_root.update_idletasks.side_effect = tk.TclError("frozen")
            with patch.object(watcher, "_recreate_tk_root") as m_recreate:
                watcher._pump_tk_events()
                m_recreate.assert_called_once()

            watcher._root = MagicMock()
            watcher._last_seq_num = 10
            watcher._empty_seq_retries = 1
            with patch.object(watcher, "_get_win32_sequence_number", return_value=11), patch.object(
                watcher, "_get_clipboard_text", return_value=""
            ), patch.object(watcher, "_recreate_tk_root") as m_rec2:
                watcher._poll_once("prev", "prev", None)
                m_rec2.assert_called_once()

            script_p = Path(tmp_dir) / "watch_clipboard.py"
            script_p.write_text("# stub\n", encoding="utf-8")
            host = NativeMessagingHost(script_path=str(script_p))
            with patch("subprocess.Popen", return_value=type("P", (), {"pid": 55})()):
                res = host._start_watcher_process({"target_dir": "."})
                self.assertEqual(res["pid"], 55)
            self.assertTrue(Path(host.stderr_log_path).is_file())


if __name__ == "__main__":
    unittest.main()

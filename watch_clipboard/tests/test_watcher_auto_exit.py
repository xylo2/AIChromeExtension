# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour l'arrêt automatique de watch_clipboard (tâches 3.35 et 3.41)."""

import io
import json
from pathlib import Path
import struct
import unittest
from unittest.mock import patch

from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.win32_process_helper import detect_parent_browser_executable, stop_watcher_after_pipe_eof


class TestWatcherAutoExit(unittest.TestCase):
    """Vérifie la config par défaut et l'arrêt automatique sur EOF du pipe natif."""

    def test_default_ini_enables_auto_exit_on_browser_close(self) -> None:
        """Vérifie que config_watch_clipboard.ini active auto_exit_on_browser_close."""
        ini_path: Path = Path(__file__).resolve().parents[1] / "config_watch_clipboard.ini"
        cfg: WatcherConfig = WatcherConfig(config_path=str(ini_path))
        self.assertTrue(cfg.auto_exit_on_browser_close)

    def test_watch_lifecycle_stops_watcher_only_when_browser_closed(self) -> None:
        """Vérifie watch_lifecycle et l'ignorance d'un EOF si un navigateur est actif."""
        stopped_ports: list[int] = []
        with patch(
            "clipboard_watcher.win32_process_helper.stop_local_watcher_http",
            side_effect=lambda p, _t: stopped_ports.append(p),
        ):
            self.assertTrue(
                stop_watcher_after_pipe_eof(18765, ["tok"], "chrome.exe", lambda _exe: False, grace_sec=0.0)
            )
            self.assertEqual(stopped_ports, [18765])

            stopped_ports.clear()
            self.assertFalse(
                stop_watcher_after_pipe_eof(18765, ["tok"], "chrome.exe", lambda _exe: True, grace_sec=0.0)
            )
            self.assertEqual(stopped_ports, [])

            with patch("clipboard_watcher.win32_process_helper.os.name", "nt"):
                self.assertFalse(
                    stop_watcher_after_pipe_eof(
                        18765, ["tok"], "", lambda exe: exe == "comet.exe", grace_sec=0.0
                    )
                )
                self.assertEqual(stopped_ports, [])
                self.assertTrue(
                    stop_watcher_after_pipe_eof(18765, ["tok"], "", lambda _exe: False, grace_sec=0.0)
                )
                self.assertEqual(stopped_ports, [18765])

        stopped_ports.clear()
        host = NativeMessagingHost(script_path="watch_clipboard.py")
        host._detect_browser_executable = lambda: "msedge.exe"  # type: ignore[method-assign]
        host._load_session_token = lambda: "tok-life"  # type: ignore[method-assign]
        msg_bytes: bytes = json.dumps({"action": "watch_lifecycle", "port": 19876, "grace_sec": 0.0}).encode("utf-8")
        fake_in = type("S", (), {"buffer": io.BytesIO(struct.pack("@I", len(msg_bytes)) + msg_bytes)})()
        fake_out = type("S", (), {"buffer": io.BytesIO()})()

        with patch("sys.stdin", fake_in), patch("sys.stdout", fake_out), patch(
            "clipboard_watcher.native_host.is_process_running", return_value=False
        ), patch(
            "clipboard_watcher.win32_process_helper.stop_local_watcher_http",
            side_effect=lambda p, _t: stopped_ports.append(p),
        ):
            host.run_once()
            out_raw: bytes = fake_out.buffer.getvalue()
            out_len: int = struct.unpack("@I", out_raw[:4])[0]
            reply = json.loads(out_raw[4 : 4 + out_len].decode("utf-8"))
            self.assertEqual(reply, {"ok": True, "watching": True, "browser": "msedge.exe"})
            self.assertEqual(stopped_ports, [19876])
        self.assertIsInstance(detect_parent_browser_executable(("chrome.exe",)), str)


if __name__ == "__main__":
    unittest.main()

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour l'extinction sur inactivité de watch_clipboard (tâche 3.106)."""

import io
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.native_host import NativeMessagingHost
from clipboard_watcher.win32_process_helper import detect_parent_browser_executable


class TestWatcherAutoExit(unittest.TestCase):
    """Vérifie la config INI (idle_shutdown_sec = 1800) et l'absence d'arrêt sur veille MV3."""

    def test_default_ini_sets_idle_shutdown_to_30_minutes(self) -> None:
        """Vérifie que config_watch_clipboard.ini configure idle_shutdown_sec à 1800 s."""
        ini_path: Path = (
            Path(__file__).resolve().parents[1] / "config_watch_clipboard.ini"
        )
        cfg: WatcherConfig = WatcherConfig(config_path=str(ini_path))
        self.assertEqual(cfg.idle_shutdown_sec, 1800.0)

    def test_native_host_tags_extension_launch_and_ignores_mv3_pipe_eof(self) -> None:
        """Vérifie WATCH_CLIPBOARD_LAUNCHED_BY=extension et que watch_lifecycle ne tue pas le démon."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            script_p = Path(tmp_dir) / "watch_clipboard.py"
            script_p.write_text("# stub\n", encoding="utf-8")
            host = NativeMessagingHost(script_path=str(script_p))
            host._stop_existing_instance = lambda _port=18765: None  # type: ignore[method-assign]
            captured_env: dict[str, str] = {}

            def _fake_spawn(
                _cmd: list[str], _wd: str, env: dict[str, str], _log: str
            ) -> dict:
                captured_env.update(env)
                return {"ok": True, "pid": 1234}

            with patch(
                "clipboard_watcher.native_host.spawn_detached_watcher",
                side_effect=_fake_spawn,
            ):
                res = host._start_watcher_process(
                    {"target_dir": tmp_dir, "browser_close_timeout_sec": 45}
                )
                self.assertTrue(res["ok"])
                self.assertEqual(
                    captured_env.get("WATCH_CLIPBOARD_LAUNCHED_BY"), "extension"
                )
                self.assertEqual(
                    captured_env.get("WATCH_CLIPBOARD_BROWSER_CLOSE_TIMEOUT"), "45"
                )

        stopped_ports: list[int] = []
        host2 = NativeMessagingHost(script_path="watch_clipboard.py")
        host2._detect_browser_executable = lambda: "msedge.exe"  # type: ignore[method-assign]
        msg_bytes: bytes = json.dumps(
            {"action": "watch_lifecycle", "port": 19876, "grace_sec": 0.0}
        ).encode("utf-8")
        fake_in = type(
            "S",
            (),
            {"buffer": io.BytesIO(struct.pack("@I", len(msg_bytes)) + msg_bytes)},
        )()
        fake_out = type("S", (), {"buffer": io.BytesIO()})()

        with (
            patch("sys.stdin", fake_in),
            patch("sys.stdout", fake_out),
            patch(
                "clipboard_watcher.win32_process_helper.stop_local_watcher_http",
                side_effect=lambda p, _t: stopped_ports.append(p),
            ),
        ):
            host2.run_once()
            out_raw: bytes = fake_out.buffer.getvalue()
            out_len: int = struct.unpack("@I", out_raw[:4])[0]
            reply = json.loads(out_raw[4 : 4 + out_len].decode("utf-8"))
            self.assertEqual(
                reply, {"ok": True, "watching": True, "browser": "msedge.exe"}
            )
            self.assertEqual(stopped_ports, [])
        self.assertIsInstance(detect_parent_browser_executable(("chrome.exe",)), str)


if __name__ == "__main__":
    unittest.main()

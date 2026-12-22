# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour GET /wakeup, port séquentiel et extinction sur inactivité."""

import json
import os
import socket
import tempfile
import time
import unittest
import urllib.request

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import StatusServer
from clipboard_watcher.watcher import ClipboardWatcher
from clipboard_watcher.watcher_browser_guard import should_exit_on_inactivity


class TestWakeupAndSequentialPort(unittest.TestCase):
    """Vérifie GET /wakeup, le rafraîchissement d'activité et le port séquentiel."""

    def test_wakeup_endpoint_and_sequential_port_fallback(self) -> None:
        """Bascule sur port+1 si port est occupé et répond sur /wakeup."""
        blocker = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        blocker.bind(("127.0.0.1", 0))
        blocker.listen(1)
        busy_port: int = blocker.getsockname()[1]
        srv = StatusServer(host="127.0.0.1", port=busy_port, api_token="tok-wake")
        try:
            started: bool = srv.start()
            self.assertTrue(started)
            self.assertGreater(srv.port, busy_port)
            srv.last_activity_at = time.monotonic() - 100.0
            prev_activity: float = srv.last_activity_at
            req = urllib.request.Request(
                f"http://127.0.0.1:{srv.port}/wakeup",
                headers={"X-Watcher-Token": "tok-wake"},
                method="GET",
            )
            with urllib.request.urlopen(req, timeout=2.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            self.assertTrue(data["ok"])
            self.assertEqual(data["service"], "watch_clipboard")
            self.assertEqual(data["port"], srv.port)
            self.assertGreater(srv.last_activity_at, prev_activity)
        finally:
            srv.stop()
            blocker.close()


class TestIdleShutdown(unittest.TestCase):
    """Vérifie l'extinction automatique après idle_shutdown_sec sans activité."""

    def test_should_exit_after_idle_timeout_unless_http_wakeup(self) -> None:
        """Reste actif si HTTP récent et s'arrête dès que idle_shutdown_sec expire."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            cfg.idle_shutdown_sec = 5.0
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)
            watcher = ClipboardWatcher(base_dir=tmp_dir, assembler=asm, config=cfg)
            srv = StatusServer(host="127.0.0.1", port=18765, assembler=asm)
            watcher.attach_status_server(srv)
            now: float = time.monotonic()
            watcher._started_at = now - 20.0
            watcher._last_activity_at = now - 20.0
            srv.last_activity_at = now - 1.0
            self.assertFalse(should_exit_on_inactivity(watcher))
            srv.last_activity_at = now - 10.0
            self.assertTrue(should_exit_on_inactivity(watcher))


if __name__ == "__main__":
    unittest.main()

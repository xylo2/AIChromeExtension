# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour ActivityLogBuffer et la route HTTP GET /activity-log."""

import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.activity_log import ActivityLogBuffer, GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler


class TestActivityLog(unittest.TestCase):
    """Vérifie l'enregistrement, le filtrage system_only et la route /activity-log."""

    def test_buffer_records_caps_and_clears(self) -> None:
        """Vérifie le tampon circulaire, le filtrage système et l'ignorance des vides."""
        buf = ActivityLogBuffer(max_entries=5)
        buf.record("INFO", "   ")
        self.assertEqual(buf.get_entries(), [])
        buf.record("OK", "demo.py")
        buf.record("SYNTAXE", "bad.py")
        buf.record("ERR", "Erreur disque")
        buf.record("EXIT", "Arrêt signal")
        self.assertEqual(len(buf.get_entries()), 4)
        sys_entries = buf.get_entries(system_only=True)
        self.assertEqual([e["category"] for e in sys_entries], ["ERR", "EXIT"])
        buf.clear()
        self.assertEqual(buf.get_entries(), [])

    def test_assembler_and_http_route_expose_activity_log(self) -> None:
        """Vérifie que /activity-log?system_only=1 exclut les OK et inclut stderr."""
        GLOBAL_ACTIVITY_LOG.clear()
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini"))
            asm.process_text("=== FILE: demo_log.py ===\nVAL = 1\n")
            GLOBAL_ACTIVITY_LOG.record("ERR", "Erreur I/O critique")
            stderr_p: str = os.path.join(tmp_dir, "watch_clipboard_stderr.log")
            with open(stderr_p, "w", encoding="utf-8") as f_err:
                f_err.write("[2026-12-11 22:10:00] [EXIT] PID=1 : Signal reçu\n")

            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = tmp_dir
            handler.assembler_ref = asm
            handler.api_token = ""
            handler.allowed_origin = ""
            handler.headers = {"Origin": "chrome-extension://abc"}  # type: ignore[assignment]
            handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]

            with patch(
                "clipboard_watcher.http_routes.read_stderr_entries",
                return_value=[{"ts": "22:10:00", "category": "STDERR", "message": "[EXIT] Signal reçu"}],
            ):
                handler.path = "/activity-log?system_only=1"
                handler.wfile = io.BytesIO()
                handler.do_GET()
            sys_data = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertTrue(sys_data["ok"])
            self.assertFalse(any("demo_log.py" in e["message"] for e in sys_data["entries"]))
            self.assertTrue(any("Erreur I/O critique" in e["message"] for e in sys_data["entries"]))
            self.assertTrue(any(e["category"] == "STDERR" for e in sys_data["entries"]))

            handler.path = "/activity-log?clear=1"
            handler.wfile = io.BytesIO()
            handler.do_GET()
            cleared = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertEqual(cleared["entries"], [])


if __name__ == "__main__":
    unittest.main()

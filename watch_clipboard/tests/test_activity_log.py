# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour ActivityLogBuffer et la route HTTP GET /activity-log."""

import io
import json
import tempfile
import unittest

from clipboard_watcher.activity_log import ActivityLogBuffer, GLOBAL_ACTIVITY_LOG
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler


class TestActivityLog(unittest.TestCase):
    """Vérifie l'enregistrement, le plafonnement, la purge et la route /activity-log."""

    def test_buffer_records_caps_and_clears(self) -> None:
        """Vérifie le tampon circulaire et l'ignorance des messages vides."""
        buf = ActivityLogBuffer(max_entries=3)
        buf.record("INFO", "   ")
        self.assertEqual(buf.get_entries(), [])
        for idx in range(5):
            buf.record("ok", f"item_{idx}.py")
        entries = buf.get_entries()
        self.assertEqual(len(entries), 3)
        self.assertEqual(entries[0]["category"], "OK")
        self.assertEqual(entries[-1]["message"], "item_4.py")
        buf.clear()
        self.assertEqual(buf.get_entries(), [])

    def test_assembler_and_http_route_expose_activity_log(self) -> None:
        """Vérifie que FileAssembler alimente GLOBAL_ACTIVITY_LOG et /activity-log."""
        GLOBAL_ACTIVITY_LOG.clear()
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini"))
            asm.process_text("=== FILE: demo_log.py ===\nVAL = 1\n")

            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = tmp_dir
            handler.assembler_ref = asm
            handler.api_token = ""
            handler.allowed_origin = ""
            handler.headers = {"Origin": "chrome-extension://abc"}  # type: ignore[assignment]
            handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]

            handler.path = "/activity-log"
            handler.wfile = io.BytesIO()
            handler.do_GET()
            data = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertTrue(data["ok"])
            self.assertTrue(any("demo_log.py" in e["message"] for e in data["entries"]))

            handler.path = "/activity-log?clear=1"
            handler.wfile = io.BytesIO()
            handler.do_GET()
            cleared = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertEqual(cleared["entries"], [])


if __name__ == "__main__":
    unittest.main()

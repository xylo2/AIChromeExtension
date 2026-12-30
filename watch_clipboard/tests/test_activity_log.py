# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour ActivityLogBuffer, read_stderr_entries et seuils de taille."""

import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.activity_log import (
    ActivityLogBuffer,
    GLOBAL_ACTIVITY_LOG,
    read_stderr_entries,
)
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.syntax_size_helper import (
    count_source_lines,
    record_size_status,
    safe_print,
)


class TestActivityLog(unittest.TestCase):
    """Vérifie le journal d'activité, la lecture stderr et les seuils de taille."""

    def test_buffer_records_caps_and_clears(self) -> None:
        """Vérifie le tampon circulaire, le filtrage système et l'ignorance des vides."""
        buf = ActivityLogBuffer(max_entries=2)
        buf.record("INFO", "   ")
        self.assertEqual(buf.get_entries(), [])
        for idx in range(12):
            buf.record("OK", f"file_{idx}.py")
        self.assertEqual(len(buf.get_entries()), 10)
        buf.record("ERR", "Erreur disque")
        buf.record("EXIT", "Arrêt signal")
        sys_entries = buf.get_entries(system_only=True)
        self.assertEqual([e["category"] for e in sys_entries], ["ERR", "EXIT"])
        buf.clear()
        self.assertEqual(buf.get_entries(), [])

    def test_read_stderr_entries_parses_dates_and_offsets(self) -> None:
        """Vérifie la lecture directe de stderr.log avec filtrage START et offset."""
        self.assertEqual(read_stderr_entries(""), [])
        with tempfile.TemporaryDirectory() as tmp_dir:
            stderr_p: str = os.path.join(tmp_dir, "watch_clipboard_stderr.log")
            lines = [
                "[2026-12-11 22:00:00] START PID=1\n",
                "[2026-12-11 22:05:12] [ERR] Erreur réseau\n",
                "Traceback brut sans date\n",
            ]
            with open(stderr_p, "w", encoding="utf-8") as f_err:
                f_err.writelines(lines)
            entries = read_stderr_entries(stderr_p, limit=10)
            self.assertEqual(len(entries), 2)
            self.assertEqual(entries[0]["ts"], "22:05:12")
            self.assertEqual(entries[1]["ts"], "--:--:--")
            offset_entries = read_stderr_entries(
                stderr_p, limit=10, min_offset=len(lines[0])
            )
            self.assertEqual(len(offset_entries), 2)
            with patch("builtins.open", side_effect=OSError("locked")):
                self.assertEqual(read_stderr_entries(stderr_p), [])

    def test_syntax_size_helper_counts_and_alerts_on_thresholds(self) -> None:
        """Vérifie le comptage de lignes, safe_print et les alertes de taille."""
        with patch("sys.stdout", None):
            safe_print("ignoré sans stdout")
        with patch("builtins.print", side_effect=BrokenPipeError("pipe")):
            safe_print("ignoré sur broken pipe")
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            self.assertIsNone(
                count_source_lines(
                    os.path.join(tmp_dir, "nope.py"), "nope.py", (".py",)
                )
            )
            small_p: str = os.path.join(tmp_dir, "small.py")
            with open(small_p, "w", encoding="utf-8") as f_s:
                f_s.write("X = 1\n" * 10)
            self.assertEqual(count_source_lines(small_p, "small.py", (".py",)), 10)

            warn_p: str = os.path.join(tmp_dir, "warn_mod.py")
            with open(warn_p, "w", encoding="utf-8") as f_w:
                f_w.write("X = 1\n" * 220)
            record_size_status(asm, warn_p, "warn_mod.py", "OK", "ok", (".py",), 210)
            self.assertIn("220 lignes", asm.last_event)

            big_p: str = os.path.join(tmp_dir, "big_mod.py")
            with open(big_p, "w", encoding="utf-8") as f_b:
                f_b.write("X = 1\n" * 260)
            record_size_status(asm, big_p, "big_mod.py", "OK", "", (".py",), 210)
            self.assertIn("TAILLE", asm.last_event)
            with patch(
                "clipboard_watcher.syntax_size_helper._resolve_measure_fn",
                return_value=None,
            ):
                self.assertIsNone(
                    count_source_lines(small_p, "tests/test_small.py", (".py",))
                )
                self.assertIsNone(count_source_lines(small_p, "notes.txt", (".py",)))
                self.assertEqual(count_source_lines(small_p, "small.py", (".py",)), 10)

    def test_assembler_and_http_route_expose_activity_log(self) -> None:
        """Vérifie que /activity-log?system_only=1 exclut les OK et inclut stderr."""
        GLOBAL_ACTIVITY_LOG.clear()
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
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

            handler.path = "/activity-log?system_only=1"
            handler.wfile = io.BytesIO()
            handler.do_GET()
            sys_data = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertTrue(sys_data["ok"])
            self.assertFalse(
                any("demo_log.py" in e["message"] for e in sys_data["entries"])
            )
            self.assertTrue(
                any("Erreur I/O critique" in e["message"] for e in sys_data["entries"])
            )
            self.assertTrue(any(e["category"] == "STDERR" for e in sys_data["entries"]))

            handler.path = "/activity-log?clear=1"
            handler.wfile = io.BytesIO()
            handler.do_GET()
            cleared = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertEqual(cleared["entries"], [])


if __name__ == "__main__":
    unittest.main()

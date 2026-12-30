# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour la sauvegarde .prev, le diff unifié et la restauration."""

import io
import json
import os
import tempfile
import unittest

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler


class _PrevHandler(_StatusRequestHandler):
    """Gestionnaire HTTP en mémoire pour tester /status, /diff-file-prev et /restore-file-prev."""

    def __init__(
        self,
        method: str,
        path: str,
        target_dir: str,
        assembler_ref: object,
        body: bytes = b"",
    ) -> None:
        self.command, self.path, self.request_version = method, path, "HTTP/1.1"
        self.rfile, self.wfile = io.BytesIO(body), io.BytesIO()
        hdrs = {"Host": "127.0.0.1", "Origin": "chrome-extension://abc"}
        if body:
            hdrs["Content-Length"] = str(len(body))
        self.headers = hdrs  # type: ignore[assignment]
        self.target_dir, self.api_token, self.allowed_origin, self.assembler_ref = (
            target_dir,
            "",
            "",
            assembler_ref,
        )
        self.status_code: int = 0

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status_code = code

    def send_header(self, keyword: str, value: str) -> None:
        pass

    def end_headers(self) -> None:
        pass

    def json_body(self) -> dict:
        return json.loads(self.wfile.getvalue().decode("utf-8"))


class TestPrevBackupAndRestore(unittest.TestCase):
    """Vérifie la sauvegarde .prev avant écrasement, le diff unifié ±2 et la restauration."""

    def test_backup_diff_and_restore_end_to_end(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            asm.process_text(
                "=== FILE: app/calc.py ===\ndef add(a, b):\n    return a + b\n"
            )
            prev_path = os.path.join(tmp_dir, ".watch_clipboard", "app", "calc.py.prev")
            self.assertFalse(os.path.exists(prev_path))

            asm.process_text("=== FILE_PART: app/calc.py | 1/2 ===\ndef add(a, b):\n")
            asm.process_text("=== FILE_PART: app/calc.py | 2/2 ===\n    return a - b\n")
            self.assertTrue(os.path.isfile(prev_path))

            h_st = _PrevHandler("GET", "/status", tmp_dir, asm)
            h_st.do_GET()
            self.assertEqual(h_st.json_body()["prev_files"], ["app/calc.py"])

            h_diff = _PrevHandler(
                "GET", "/diff-file-prev?file=app/calc.py", tmp_dir, asm
            )
            h_diff.do_GET()
            diff_data = h_diff.json_body()
            self.assertTrue(diff_data["ok"])
            self.assertIn("-    return a + b", diff_data["diff"])
            self.assertIn("+    return a - b", diff_data["diff"])

            h_bad = _PrevHandler(
                "GET", "/diff-file-prev?file=../secret.py", tmp_dir, asm
            )
            h_bad.do_GET()
            self.assertEqual(h_bad.status_code, 404)

            body_rs = json.dumps({"file": "app/calc.py"}).encode("utf-8")
            h_rs = _PrevHandler(
                "POST", "/restore-file-prev", tmp_dir, asm, body=body_rs
            )
            h_rs.do_POST()
            rs_data = h_rs.json_body()
            self.assertTrue(rs_data["ok"])
            self.assertEqual(rs_data["last_event"], "[RESTAURÉ] app/calc.py")
            with open(
                os.path.join(tmp_dir, "app", "calc.py"), "r", encoding="utf-8"
            ) as f_restored:
                self.assertIn("return a + b", f_restored.read())


if __name__ == "__main__":
    unittest.main()

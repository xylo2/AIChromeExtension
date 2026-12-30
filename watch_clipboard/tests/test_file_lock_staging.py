# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour le verrouillage manuel 🔒/🔓 et la mise en attente .staged."""

import io
import json
import os
import tempfile
import unittest

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.status_server import _StatusRequestHandler


class _LockHandler(_StatusRequestHandler):
    """Gestionnaire HTTP en mémoire pour tester /status et /toggle-file-lock."""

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


class TestFileLockStaging(unittest.TestCase):
    """Vérifie locked.txt, la mise en attente .staged et l'application au déverrouillage."""

    def test_lock_stage_and_unlock_applies_to_disk(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            target_file = os.path.join(tmp_dir, "src", "service.py")
            asm.process_text("=== FILE: src/service.py ===\nVERSION = 1\n")
            self.assertTrue(os.path.isfile(target_file))

            h_lock = _LockHandler(
                "POST",
                "/toggle-file-lock",
                tmp_dir,
                asm,
                body=json.dumps({"file": "src/service.py"}).encode("utf-8"),
            )
            h_lock.do_POST()
            res_lock = h_lock.json_body()
            self.assertTrue(res_lock["ok"])
            self.assertTrue(res_lock["locked"])
            self.assertEqual(res_lock["locked_files"], ["src/service.py"])
            self.assertTrue(
                os.path.isfile(os.path.join(tmp_dir, ".watch_clipboard", "locked.txt"))
            )

            asm.process_text("=== FILE_PART: src/service.py | 1/2 ===\nVERSION = 2\n")
            asm.process_text(
                "=== FILE_PART: src/service.py | 2/2 ===\nMODE = 'staged'\n"
            )
            with open(target_file, "r", encoding="utf-8") as f_cur:
                self.assertEqual(f_cur.read(), "VERSION = 1\n")
            staged_path = os.path.join(
                tmp_dir, ".watch_clipboard", "src", "service.py.staged"
            )
            self.assertTrue(os.path.isfile(staged_path))

            h_st = _LockHandler("GET", "/status", tmp_dir, asm)
            h_st.do_GET()
            st_data = h_st.json_body()
            self.assertEqual(st_data["locked_files"], ["src/service.py"])
            self.assertEqual(st_data["staged_files"], ["src/service.py"])

            h_unlock = _LockHandler(
                "POST",
                "/toggle-file-lock",
                tmp_dir,
                asm,
                body=json.dumps({"file": "src/service.py"}).encode("utf-8"),
            )
            h_unlock.do_POST()
            res_unlock = h_unlock.json_body()
            self.assertTrue(res_unlock["ok"])
            self.assertFalse(res_unlock["locked"])
            self.assertFalse(os.path.exists(staged_path))
            self.assertEqual(res_unlock["prev_files"], ["src/service.py"])
            with open(target_file, "r", encoding="utf-8") as f_after:
                self.assertEqual(f_after.read(), "VERSION = 2\nMODE = 'staged'\n")

            h_bad = _LockHandler(
                "POST",
                "/toggle-file-lock",
                tmp_dir,
                asm,
                body=json.dumps({"file": "../outside.py"}).encode("utf-8"),
            )
            h_bad.do_POST()
            self.assertEqual(h_bad.status_code, 400)


if __name__ == "__main__":
    unittest.main()

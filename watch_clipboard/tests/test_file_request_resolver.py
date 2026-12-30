# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Tests unitaires de résolution des fichiers cités par l'IA et de la route HTTP associée.

"""Module test_file_request_resolver.py."""

import io
import json
import os
import tempfile
import unittest
from clipboard_watcher.file_request_resolver import RequestedFilesResolver
from clipboard_watcher.status_server import _StatusRequestHandler


class _ReqFilesHandler(_StatusRequestHandler):
    """Handler HTTP en mémoire pour tester POST /resolve-requested-files."""

    def __init__(self, target_dir: str, body: bytes) -> None:
        self.target_dir = target_dir
        self.api_token = ""
        self.assembler_ref = None
        self.path = "/resolve-requested-files"
        self.headers = {"Content-Length": str(len(body))}
        self.rfile = io.BytesIO(body)
        self.wfile = io.BytesIO()
        self.status_code = 0

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status_code = code

    def send_header(self, keyword: str, value: str) -> None:
        pass

    def end_headers(self) -> None:
        pass

    def json_body(self) -> dict:
        return json.loads(self.wfile.getvalue().decode("utf-8"))


class TestFileRequestResolver(unittest.TestCase):
    """Vérifie la résolution directe, par suffixe, par basename et les tests liés."""

    def test_resolves_incomplete_paths_related_tests_and_blocks_traversal(self) -> None:
        """Résout les chemins incomplets, inclut les tests liés et bloque '..'."""
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "tools", "ChromeAI"))
            os.makedirs(
                os.path.join(tmp, "tools", "watch_clipboard", "clipboard_watcher")
            )
            os.makedirs(os.path.join(tmp, "tools", "watch_clipboard", "tests"))
            f1 = os.path.join(tmp, "tools", "ChromeAI", "bg_routes.js")
            f2 = os.path.join(
                tmp,
                "tools",
                "watch_clipboard",
                "clipboard_watcher",
                "file_reader_api.py",
            )
            t2 = os.path.join(
                tmp, "tools", "watch_clipboard", "tests", "test_file_reader_api.py"
            )
            with open(f1, "w", encoding="utf-8") as out1:
                out1.write("class BgMessageRouter {}\n")
            with open(f2, "w", encoding="utf-8") as out2:
                out2.write("class SavedFileReader:\n    pass\n")
            with open(t2, "w", encoding="utf-8") as out_t:
                out_t.write(
                    "from clipboard_watcher.file_reader_api import SavedFileReader\n"
                )

            is_within = lambda cand, roots: any(
                os.path.commonpath([os.path.realpath(cand), os.path.realpath(r)])
                == os.path.realpath(r)
                for r in roots
            )
            resolver = RequestedFilesResolver(
                tmp, os.path.join(tmp, "tools"), is_within
            )
            res_no_test = resolver.resolve_and_bundle(
                [
                    "ChromeAI/bg_routes.js",
                    "file_reader_api.py",
                    "../secret.txt",
                    "missing.py",
                ],
                include_tests=False,
            )
            self.assertEqual(
                res_no_test["found_paths"],
                [
                    "tools/ChromeAI/bg_routes.js",
                    "tools/watch_clipboard/clipboard_watcher/file_reader_api.py",
                ],
            )
            self.assertEqual(
                res_no_test["related_test_paths"],
                ["tools/watch_clipboard/tests/test_file_reader_api.py"],
            )
            self.assertEqual(
                res_no_test["missing_paths"], ["../secret.txt", "missing.py"]
            )
            self.assertEqual(res_no_test["file_count"], 2)

            payload = json.dumps(
                {
                    "paths": ["file_reader_api.py"],
                    "project": "tools",
                    "include_tests": True,
                }
            ).encode("utf-8")
            handler = _ReqFilesHandler(tmp, payload)
            handler.do_POST()
            data = handler.json_body()
            self.assertEqual(handler.status_code, 200)
            self.assertTrue(data["ok"])
            self.assertEqual(data["file_count"], 2)
            self.assertIn(
                "--- tools/watch_clipboard/tests/test_file_reader_api.py ---",
                data["content"],
            )

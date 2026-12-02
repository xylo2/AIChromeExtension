# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.todo_api import find_project_todo_path, read_project_todo


class _TodoHandler(_StatusRequestHandler):
    """Gestionnaire HTTP en mémoire pour tester has_todo et GET /todo-file."""

    def __init__(self, path: str, target_dir: str) -> None:
        self.command = "GET"
        self.path = path
        self.request_version = "HTTP/1.1"
        self.rfile = io.BytesIO()
        self.wfile = io.BytesIO()
        self.headers = {"Host": "127.0.0.1", "Origin": "chrome-extension://abc"}  # type: ignore[assignment]
        self.target_dir = target_dir
        self.api_token = ""
        self.allowed_origin = ""
        self.assembler_ref = None
        self.status_code: int = 0

    def send_response(self, code: int, message: str | None = None) -> None:
        self.status_code = code

    def send_header(self, keyword: str, value: str) -> None:
        pass

    def end_headers(self) -> None:
        pass

    def json_body(self) -> dict:
        return json.loads(self.wfile.getvalue().decode("utf-8"))


class TestTodoEndpoint(unittest.TestCase):
    """Vérifie has_todo, GET /todo-file et les cas limites (dossier, traversée, OSError)."""

    def test_status_has_todo_and_todo_file_route(self) -> None:
        with tempfile.TemporaryDirectory() as ws_tmp:
            ws = Path(ws_tmp)
            proj_a = ws / "ProjA"
            proj_a.mkdir()
            (proj_a / "todo.md").write_text("- [ ] Tâche 1\n", encoding="utf-8")

            proj_b = ws / "ProjB"
            proj_b.mkdir()
            (proj_b / "TODO.md").mkdir()

            h_st_a = _TodoHandler("/status?project=ProjA", str(ws))
            h_st_a.do_GET()
            self.assertEqual(h_st_a.status_code, 200)
            self.assertTrue(h_st_a.json_body()["has_todo"])

            h_st_b = _TodoHandler("/status?project=ProjB", str(ws))
            h_st_b.do_GET()
            self.assertFalse(h_st_b.json_body()["has_todo"])

            h_file_a = _TodoHandler("/todo-file?project=ProjA", str(ws))
            h_file_a.do_GET()
            self.assertEqual(h_file_a.status_code, 200)
            body_a = h_file_a.json_body()
            self.assertTrue(body_a["ok"])
            self.assertEqual(body_a["filename"], "todo.md")
            self.assertEqual(body_a["content"], "- [ ] Tâche 1\n")

            h_file_b = _TodoHandler("/todo-file?project=ProjB", str(ws))
            h_file_b.do_GET()
            self.assertEqual(h_file_b.status_code, 404)
            self.assertFalse(h_file_b.json_body()["ok"])

            h_trav = _TodoHandler("/todo-file?project=../ProjA", str(ws))
            h_trav.do_GET()
            self.assertEqual(h_trav.status_code, 404)

            self.assertIsNone(find_project_todo_path(str(ws / "inexistant"), lambda *_a: True))
            with patch("builtins.open", side_effect=OSError("lecture impossible")):
                ok_err, _, msg_err = read_project_todo(str(proj_a), lambda *_a: True)
                self.assertFalse(ok_err)
                self.assertIn("lecture impossible", msg_err)


if __name__ == "__main__":
    unittest.main()

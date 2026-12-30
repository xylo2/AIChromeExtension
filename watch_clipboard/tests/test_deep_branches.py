# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.status_server import _StatusRequestHandler


class TestDeepBranches(unittest.TestCase):
    """Couvre les branches profondes de status_server.py pour Git et le routage."""

    def test_status_server_git_and_resolution_edge_cases(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = tmp_dir
            handler.assembler_ref = None
            handler.api_token = ""
            handler.allowed_origin = ""
            handler.wfile = io.BytesIO()
            handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]

            handler.headers = {"Content-Length": "10"}  # type: ignore[assignment]
            handler.rfile = io.BytesIO(b"1234567890")
            handler._drain_unread_body(max_bytes=100)

            self.assertFalse(handler._is_within_allowed_roots(tmp_dir, [tmp_dir]))

            git_repo = root / "repo"
            sub_proj = git_repo / "sub_proj"
            sub_proj.mkdir(parents=True)
            handler.target_dir = str(sub_proj)

            def _fake_git_status_err(cmd: list[str], **_kw: object) -> object:
                if "rev-parse" in cmd:
                    return type(
                        "R",
                        (),
                        {"returncode": 0, "stdout": str(git_repo) + "\n", "stderr": ""},
                    )()
                return type(
                    "R",
                    (),
                    {"returncode": 1, "stdout": "", "stderr": "git status failed"},
                )()

            with patch("subprocess.run", side_effect=_fake_git_status_err):
                ok_s, _, err_s = handler._git_status_entries()
                self.assertFalse(ok_s)
                self.assertIn("git status failed", err_s)

            def _fake_git_rename_and_diff(cmd: list[str], **_kw: object) -> object:
                if "rev-parse" in cmd and "--show-toplevel" in cmd:
                    return type(
                        "R",
                        (),
                        {"returncode": 0, "stdout": str(git_repo) + "\n", "stderr": ""},
                    )()
                if "status" in cmd and "--porcelain" in cmd:
                    return type(
                        "R",
                        (),
                        {
                            "returncode": 0,
                            "stdout": "R  old.py -> new.py\n",
                            "stderr": "",
                        },
                    )()
                if "rev-parse" in cmd and "--verify" in cmd:
                    return type(
                        "R", (), {"returncode": 1, "stdout": "", "stderr": ""}
                    )()
                if "diff" in cmd:
                    return type(
                        "R",
                        (),
                        {
                            "returncode": 0,
                            "stdout": "diff --git a/x b/x\n",
                            "stderr": "",
                        },
                    )()
                return type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()

            with patch("subprocess.run", side_effect=_fake_git_rename_and_diff):
                ok_r, entries_r, _ = handler._git_status_entries()
                self.assertTrue(ok_r)
                self.assertEqual(entries_r[0]["path"], "new.py")
                ok_d, diff_txt, _ = handler._git_diff_selected(["/abs.py", "new.py"])
                self.assertTrue(ok_d)
                self.assertIn("WORKING TREE", diff_txt)

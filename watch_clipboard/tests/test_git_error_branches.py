# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.status_server import _StatusRequestHandler


class TestGitErrorBranches(unittest.TestCase):
    """Couvre les branches d'erreur de git add, git commit et git push."""

    def test_git_add_commit_and_push_failures(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            git_repo = Path(tmp_dir) / "repo"
            git_repo.mkdir()
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = str(git_repo)

            def _fake_add_fail(cmd: list[str], **_kw: object) -> object:
                if "rev-parse" in cmd:
                    return type(
                        "R",
                        (),
                        {"returncode": 0, "stdout": str(git_repo) + "\n", "stderr": ""},
                    )()
                if "add" in cmd:
                    return type(
                        "R", (), {"returncode": 1, "stdout": "", "stderr": "add error"}
                    )()
                return type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()

            with patch("subprocess.run", side_effect=_fake_add_fail):
                ok_add, err_add = handler._git_commit_and_push("commit", message="msg")
                self.assertFalse(ok_add)
                self.assertIn("add error", err_add)

            def _fake_commit_fail(cmd: list[str], **_kw: object) -> object:
                if "rev-parse" in cmd:
                    return type(
                        "R",
                        (),
                        {"returncode": 0, "stdout": str(git_repo) + "\n", "stderr": ""},
                    )()
                if "commit" in cmd:
                    return type(
                        "R",
                        (),
                        {"returncode": 1, "stdout": "", "stderr": "nothing to commit"},
                    )()
                return type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})()

            with patch("subprocess.run", side_effect=_fake_commit_fail):
                ok_cm, err_cm = handler._git_commit_and_push("commit", message="msg")
                self.assertFalse(ok_cm)
                self.assertIn("nothing to commit", err_cm)

            with (
                patch.object(handler, "_find_git_root", return_value=str(git_repo)),
                patch.dict(
                    os.environ, {"HOME": "", "USERPROFILE": tmp_dir}, clear=False
                ),
                patch("os.name", "nt"),
                patch(
                    "subprocess.run",
                    return_value=type(
                        "R",
                        (),
                        {"returncode": 1, "stdout": "", "stderr": "fatal: rejected"},
                    )(),
                ),
            ):
                ok_pu, err_pu = handler._git_commit_and_push(
                    "push", remote="origin", branch="main"
                )
                self.assertFalse(ok_pu)
                self.assertIn("fatal: rejected", err_pu)

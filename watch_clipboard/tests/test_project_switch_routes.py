# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.git_api import GitOperations
from clipboard_watcher.project_resolver import (
    list_workspace_projects,
    resolve_project_dir,
)
from clipboard_watcher.status_server import _StatusRequestHandler


class _ProjectHandler(_StatusRequestHandler):
    """Gestionnaire HTTP en mémoire pour tester le ciblage dynamique par projet."""

    def __init__(
        self, method: str, path: str, body: bytes = b"", target_dir: str = "."
    ) -> None:
        self.command, self.path, self.request_version = method, path, "HTTP/1.1"
        self.rfile, self.wfile = io.BytesIO(body), io.BytesIO()
        self.headers = {
            "Host": "127.0.0.1",
            "Origin": "chrome-extension://abc",
            "Content-Length": str(len(body)),
        }  # type: ignore[assignment]
        self.target_dir, self.api_token, self.allowed_origin, self.assembler_ref = (
            target_dir,
            "",
            "",
            None,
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


class TestProjectSwitchRoutes(unittest.TestCase):
    """Vérifie la sécurité, le ciblage par projet (git, tests, build, export) et l'isolation cache."""

    def test_project_resolver_security_and_listing_edge_cases(self) -> None:
        with tempfile.TemporaryDirectory() as ws_tmp:
            ws = Path(ws_tmp)
            ws_real = os.path.realpath(str(ws))
            (ws / "ProjA").mkdir()
            (ws / "tools").mkdir()
            (ws / "pkg.egg-info").mkdir()
            (ws / ".hidden_dir").mkdir()
            self.assertEqual(list_workspace_projects(str(ws)), ["ProjA", "tools"])
            self.assertEqual(list_workspace_projects(str(ws / "inexistant")), [])
            is_in = lambda c, r: os.path.commonpath([r[0], c]) == r[0] and c != r[0]
            for bad in ("", ".", "../outside", "/abs/path", "inexistant"):
                self.assertEqual(resolve_project_dir(str(ws), bad, is_in), ws_real)
            self.assertEqual(
                resolve_project_dir(str(ws), "ProjA", is_in),
                os.path.realpath(str(ws / "ProjA")),
            )

    def test_git_status_ignores_windows_drive_case_mismatch_at_repo_root(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            repo_dir = Path(tmp_dir) / "tools"
            repo_dir.mkdir()
            recorded_cmds: list[list[str]] = []

            def _fake_run(cmd: list[str], **_kw: object) -> object:
                recorded_cmds.append(list(cmd))
                if "rev-parse" in cmd:
                    return type(
                        "R",
                        (),
                        {
                            "returncode": 0,
                            "stdout": str(repo_dir).upper() + "\n",
                            "stderr": "",
                        },
                    )()
                return type(
                    "R",
                    (),
                    {
                        "returncode": 0,
                        "stdout": " M ChromeAI/content.js\n",
                        "stderr": "",
                    },
                )()

            git_ops = GitOperations(
                target_dir=str(repo_dir).lower(),
                is_within_roots_fn=lambda _c, _r: True,
                run_fn=_fake_run,
            )
            ok, entries, err = git_ops.status_entries()
            self.assertTrue(ok, msg=err)
            self.assertEqual(entries, [{"status": "M", "path": "ChromeAI/content.js"}])
            status_cmd = [c for c in recorded_cmds if "status" in c][0]
            self.assertNotIn("--", status_cmd)

    def test_workspace_projects_status_git_tests_build_export_and_cache(self) -> None:
        real_exporter_repo = Path(__file__).resolve().parents[3] / "ProjectExporter"
        with tempfile.TemporaryDirectory() as ws_tmp:
            ws = Path(ws_tmp)
            (ws / "tools").mkdir()
            (ws / ".watch_clipboard").mkdir()
            if (real_exporter_repo / "src" / "project_exporter").is_dir():
                shutil.copytree(
                    real_exporter_repo / "src", ws / "ProjectExporter" / "src"
                )
            proj_a = ws / "ProjA"
            (proj_a / "tools").mkdir(parents=True)
            (proj_a / "tools" / "run_tests_clip.py").write_text(
                "print('PROJ_A_TESTS_OK')\n", encoding="utf-8"
            )
            (proj_a / "tools" / "build_package.py").write_text(
                "print('BUILD_PROJ_A_OK')\n", encoding="utf-8"
            )
            subprocess.run(
                ["git", "init", "-b", "main"],
                cwd=proj_a,
                check=True,
                capture_output=True,
            )
            (proj_a / "app.py").write_text("x = 1\n", encoding="utf-8")
            proj_b = ws / "ProjB"
            (proj_b / "docs").mkdir(parents=True)
            (proj_b / "docs" / "PROJB_INTERFACE.md").write_text(
                "# Interface ProjB\n", encoding="utf-8"
            )

            h_list = _ProjectHandler("GET", "/workspace-projects", target_dir=str(ws))
            h_list.do_GET()
            self.assertEqual(
                h_list.json_body()["projects"],
                ["ProjA", "ProjB", "ProjectExporter", "tools"]
                if (ws / "ProjectExporter").is_dir()
                else ["ProjA", "ProjB", "tools"],
            )
            h_st = _ProjectHandler("GET", "/status?project=ProjA", target_dir=str(ws))
            h_st.do_GET()
            self.assertTrue(
                h_st.json_body()["has_git"] and h_st.json_body()["has_run_tests_clip"]
            )
            h_git = _ProjectHandler(
                "GET", "/git-status?project=ProjA", target_dir=str(ws)
            )
            h_git.do_GET()
            self.assertIn("app.py", [e["path"] for e in h_git.json_body()["entries"]])
            h_bld = _ProjectHandler(
                "POST",
                "/build-package",
                body=b'{"project":"ProjA"}',
                target_dir=str(ws),
            )
            h_bld.do_POST()
            self.assertIn("BUILD_PROJ_A_OK", h_bld.json_body()["output"])
            h_run = _ProjectHandler(
                "POST", "/run-tests", body=b'{"project":"ProjA"}', target_dir=str(ws)
            )
            h_run.do_POST()
            self.assertTrue(h_run.json_body()["passed"])
            if (real_exporter_repo / "src" / "project_exporter").is_dir():
                h_exp = _ProjectHandler(
                    "POST",
                    "/export-project",
                    body=b'{"mode":"full","project":"ProjA"}',
                    target_dir=str(ws),
                )
                h_exp.do_POST()
                exp_content = h_exp.json_body()["content"]
                self.assertIn("--- ProjA/app.py ---", exp_content)
                self.assertIn(
                    "--- ProjA/../ProjB/docs/PROJB_INTERFACE.md ---", exp_content
                )
            asm = FileAssembler(
                base_dir=str(ws), config=WatcherConfig(config_path="missing.ini")
            )
            asm.process_text("=== FILE_PART: ProjA/src/mod.py | 1/2 ===\na = 1\n")
            asm.process_text("=== FILE_PART: ProjB/src/mod.py | 1/2 ===\nb = 2\n")
            self.assertTrue(
                (ws / ".watch_clipboard" / "ProjA" / "src" / "mod.py.part1").is_file()
            )
            self.assertTrue(
                (ws / ".watch_clipboard" / "ProjB" / "src" / "mod.py.part1").is_file()
            )

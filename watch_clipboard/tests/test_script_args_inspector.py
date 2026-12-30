# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.script_args_inspector import inspect_python_script_args
from clipboard_watcher.status_server import _StatusRequestHandler
from clipboard_watcher.test_runner_api import LiveTestManager


class TestScriptArgsInspector(unittest.TestCase):
    """Vérifie la découverte AST des arguments CLI avec valeurs par défaut et GET /test-runner-args."""

    def test_inspects_argparse_and_sys_argv_with_managed_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            script = Path(tmp_dir) / "custom_runner.py"
            script.write_text(
                "import argparse, sys\n"
                "p = argparse.ArgumentParser()\n"
                "p.add_argument('--no-clipboard', action='store_true')\n"
                "p.add_argument('--report-file', default='')\n"
                "p.add_argument('--coverage-file', default='')\n"
                "p.add_argument('--failed-tests', default='')\n"
                "p.add_argument('--min-coverage', default='85')\n"
                "p.add_argument('-v', '--verbose', action='store_true', help='Mode verbeux')\n"
                "p.add_argument('--no-cache', action='store_false', help='Sans cache')\n"
                "p.add_argument('suite', help='Nom suite')\n"
                "if '--fast' in sys.argv:\n"
                "    pass\n",
                encoding="utf-8",
            )
            specs = inspect_python_script_args(str(script))
            names = [s["name"] for s in specs]
            self.assertEqual(
                names,
                [
                    "no_clipboard",
                    "report_file",
                    "coverage_file",
                    "failed_tests",
                    "min_coverage",
                    "verbose",
                    "no_cache",
                    "suite",
                    "fast",
                ],
            )
            by_name = {s["name"]: s for s in specs}
            self.assertTrue(by_name["no_clipboard"]["default"])
            self.assertEqual(by_name["report_file"]["default"], "<auto>")
            self.assertEqual(by_name["coverage_file"]["default"], "<auto>")
            self.assertEqual(by_name["failed_tests"]["default"], "")
            self.assertEqual(by_name["min_coverage"]["default"], "85")
            self.assertFalse(by_name["verbose"]["default"])
            self.assertTrue(by_name["no_cache"]["default"])
            self.assertTrue(by_name["suite"]["positional"])

            cmd = LiveTestManager._build_runner_cmd(
                "run_tests_clip.py",
                True,
                "/tmp/rep.txt",
                "/tmp/cov.txt",
                ["test_a"],
                [
                    "--clipboard",
                    "--no-clipboard",
                    "--failed-tests",
                    '["test_a"]',
                    "--min-coverage",
                    "90",
                ],
            )
            self.assertEqual(cmd.count("--no-clipboard"), 1)
            self.assertNotIn("--clipboard", cmd)
            self.assertEqual(cmd.count("--failed-tests"), 1)
            self.assertIn("--min-coverage", cmd)
            handler = object.__new__(_StatusRequestHandler)
            handler.target_dir = tmp_dir
            handler.default_test_runner = "custom_runner.py"
            handler.api_token = ""
            handler.allowed_origin = ""
            handler.assembler_ref = None
            handler.headers = {"Origin": "chrome-extension://abc"}  # type: ignore[assignment]
            handler.path = "/test-runner-args?test_runner=custom_runner.py"
            handler.wfile = io.BytesIO()
            handler.send_response = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.send_header = lambda *_a, **_kw: None  # type: ignore[method-assign]
            handler.end_headers = lambda: None  # type: ignore[method-assign]
            handler.do_GET()
            data = json.loads(handler.wfile.getvalue().decode("utf-8"))
            self.assertTrue(data["ok"])
            self.assertEqual(data["script"], "custom_runner.py")
            self.assertEqual(len(data["args"]), 9)

    def test_follows_tests_runner_delegation_wrapper(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            ws = Path(tmp_dir)
            fake_pkg = ws / "TestsRunner" / "src" / "tests_runner"
            fake_pkg.mkdir(parents=True)
            (fake_pkg / "cli.py").write_text(
                "import argparse\n"
                "def build():\n"
                "    p = argparse.ArgumentParser()\n"
                "    p.add_argument('--fix', action='store_true', help='Corriger SPDX')\n"
                "    p.add_argument('--min-coverage', default='85', help='Couverture min')\n"
                "    p.add_argument('--no-clipboard', action='store_true')\n",
                encoding="utf-8",
            )
            proj_tools = ws / "ProjA" / "tools"
            proj_tools.mkdir(parents=True)
            wrapper = proj_tools / "run_tests_clip.py"
            wrapper.write_text(
                "from tests_runner import run_cli\nrun_cli()\n", encoding="utf-8"
            )

            with patch("importlib.util.find_spec", return_value=None):
                specs = inspect_python_script_args(str(wrapper))
            by_name = {s["name"]: s for s in specs}
            self.assertIn("fix", by_name)
            self.assertIn("min_coverage", by_name)
            self.assertTrue(by_name["no_clipboard"]["default"])

    def test_collect_user_artifacts_reads_explicit_report_and_coverage_files(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            (root / "out_rep.txt").write_text("RAPPORT DETAILLE\n", encoding="utf-8")
            (root / "out_cov.txt").write_text("COUVERTURE 95%\n", encoding="utf-8")
            artifacts = LiveTestManager.collect_user_artifacts(
                tmp_dir,
                [
                    "--report-file",
                    "out_rep.txt",
                    "--coverage-file=out_cov.txt",
                    "--report-file",
                    "../outside.txt",
                ],
            )
            self.assertEqual(len(artifacts), 2)
            self.assertEqual(artifacts[0]["filename"], "out_rep.txt")
            self.assertEqual(artifacts[0]["content"], "RAPPORT DETAILLE\n")
            self.assertEqual(artifacts[1]["flag"], "--coverage-file")
            self.assertEqual(artifacts[1]["content"], "COUVERTURE 95%\n")


if __name__ == "__main__":
    unittest.main()

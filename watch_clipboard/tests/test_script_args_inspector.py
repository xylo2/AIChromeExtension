# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import io
import json
from pathlib import Path
import tempfile
import unittest

from clipboard_watcher.script_args_inspector import inspect_python_script_args
from clipboard_watcher.status_server import _StatusRequestHandler


class TestScriptArgsInspector(unittest.TestCase):
    """Vérifie la découverte AST des arguments CLI et la route GET /test-runner-args."""

    def test_inspects_argparse_and_sys_argv_while_filtering_internal_flags(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            script = Path(tmp_dir) / "custom_runner.py"
            script.write_text(
                "import argparse, sys\n"
                "p = argparse.ArgumentParser()\n"
                "p.add_argument('--no-clipboard', action='store_true')\n"
                "p.add_argument('--report-file', default='')\n"
                "p.add_argument('-v', '--verbose', action='store_true', help='Mode verbeux')\n"
                "p.add_argument('--no-cache', action='store_false', help='Sans cache')\n"
                "p.add_argument('--pattern', default='test_*.py', help='Filtre fichiers')\n"
                "p.add_argument('suite', help='Nom suite')\n"
                "if '--fast' in sys.argv:\n"
                "    pass\n",
                encoding="utf-8",
            )
            specs = inspect_python_script_args(str(script))
            names = [s["name"] for s in specs]
            self.assertEqual(names, ["verbose", "no_cache", "pattern", "suite", "fast"])
            by_name = {s["name"]: s for s in specs}
            self.assertEqual(by_name["verbose"]["kind"], "bool")
            self.assertFalse(by_name["verbose"]["default"])
            self.assertEqual(by_name["no_cache"]["kind"], "bool")
            self.assertTrue(by_name["no_cache"]["default"])
            self.assertEqual(by_name["pattern"]["kind"], "value")
            self.assertEqual(by_name["pattern"]["default"], "test_*.py")
            self.assertTrue(by_name["suite"]["positional"])
            self.assertEqual(by_name["fast"]["kind"], "bool")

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
            self.assertEqual(len(data["args"]), 5)


if __name__ == "__main__":
    unittest.main()

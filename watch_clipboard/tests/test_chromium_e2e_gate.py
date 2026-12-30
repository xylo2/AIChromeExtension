# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests du garde-fou E2E Chromium avant commit et du serveur mock."""

import json
import os
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import urllib.request

_TOOLS_ROOT: Path = Path(__file__).resolve().parents[2]
_ASSISTANT_DIR: Path = _TOOLS_ROOT / "ChromeAI-Assistant"
_E2E_DIR: Path = _TOOLS_ROOT / "ChromeAI" / "tests" / "e2e"
for _p in (str(_ASSISTANT_DIR), str(_E2E_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from clipboard_watcher.git_api import GitOperations
from clipboard_watcher.git_precommit import verify_chrome_e2e_before_commit
from e2e_mock_server import start_e2e_mock_server
import run_e2e_chromium


class TestChromiumE2EGate(unittest.TestCase):
    """Vérifie le garde pré-commit E2E Chromium et les endpoints mock."""

    def test_verify_chrome_e2e_before_commit_blocks_stale_or_missing_stamp(
        self,
    ) -> None:
        """Vérifie le blocage pré-commit si le marqueur E2E est absent ou périmé."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            root = Path(tmp_dir)
            chrome_file = root / "ChromeAI" / "popup.js"
            chrome_file.parent.mkdir(parents=True)
            chrome_file.write_text("console.log('v1');\n", encoding="utf-8")
            ok_other, err_other = verify_chrome_e2e_before_commit(
                tmp_dir, ["README.md"]
            )
            self.assertTrue(ok_other)
            self.assertEqual(err_other, "")
            ok_missing, err_missing = verify_chrome_e2e_before_commit(
                tmp_dir, ["ChromeAI/popup.js"]
            )
            self.assertFalse(ok_missing)
            self.assertIn("--e2e", err_missing)
            stamp_p = root / ".watch_clipboard" / "e2e_chromium_ok.json"
            stamp_p.parent.mkdir(parents=True)
            stamp_p.write_text(
                json.dumps({"passed": True, "timestamp": time.time() + 10.0}),
                encoding="utf-8",
            )
            self.assertTrue(
                verify_chrome_e2e_before_commit(tmp_dir, ["ChromeAI/popup.js"])[0]
            )
            git_ops = GitOperations(
                tmp_dir, lambda _c, _r: True, find_git_root_fn=lambda: tmp_dir
            )
            stamp_p.write_text(
                json.dumps({"passed": True, "timestamp": time.time() - 60.0}),
                encoding="utf-8",
            )
            ok_commit, err_commit = git_ops.commit_and_push(
                "commit", message="feat: ui", files=["ChromeAI/popup.js"]
            )
            self.assertFalse(ok_commit)
            self.assertIn("--e2e", err_commit)

    def test_mock_server_endpoints_and_linux_display_guard(self) -> None:
        """Vérifie les endpoints du serveur mock E2E et le garde d'affichage Linux."""
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        srv, port, state = start_e2e_mock_server()
        base = f"http://127.0.0.1:{port}"
        try:
            req_opt = urllib.request.Request(f"{base}/status", method="OPTIONS")
            with opener.open(req_opt, timeout=3) as r_opt:
                self.assertEqual(r_opt.status, 204)
            with opener.open(f"{base}/last-syntax-error", timeout=3) as r_syn:
                syn_data = json.loads(r_syn.read().decode("utf-8"))
                self.assertEqual(syn_data["syntax_error"]["file"], "tools/bad.py")
            with opener.open(f"{base}/git-status", timeout=3) as r_gs:
                self.assertTrue(json.loads(r_gs.read().decode("utf-8"))["ok"])

            for endpoint, payload in [
                ("/resolve-requested-files", {"paths": ["tools/README.md"]}),
                ("/toggle-file-lock", {"file": "tools/e2e_browser_ok.py"}),
                ("/git-diff", {"files": ["ChromeAI/popup.js"]}),
                ("/git-commit", {"message": "feat: e2e"}),
                ("/process-clipboard", {"text": "=== FILE: demo.py ===\nx = 1"}),
            ]:
                req = urllib.request.Request(
                    f"{base}{endpoint}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with opener.open(req, timeout=3) as resp:
                    self.assertTrue(json.loads(resp.read().decode("utf-8"))["ok"])

            self.assertEqual(state["locked_files"], ["tools/e2e_browser_ok.py"])
            self.assertEqual(state["git_commits"], ["feat: e2e"])
        finally:
            srv.shutdown()
            srv.server_close()

        with (
            patch.object(sys, "platform", "linux"),
            patch.dict(os.environ, {"DISPLAY": "", "WAYLAND_DISPLAY": ""}, clear=False),
        ):
            self.assertFalse(run_e2e_chromium._has_linux_display())
            self.assertEqual(run_e2e_chromium.run_chromium_e2e(strict=False), 0)
            self.assertEqual(run_e2e_chromium.run_chromium_e2e(strict=True), 1)


if __name__ == "__main__":
    unittest.main()

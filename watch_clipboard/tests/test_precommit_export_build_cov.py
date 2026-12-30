# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests ciblés pour git_precommit, export_api et build_api."""

from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.git_precommit import (
    collect_tracked_diff,
    filter_valid_git_paths,
    is_noisy_diff_file,
    normalize_modified_text_files,
    repair_urls_before_commit,
    summarize_untracked_test,
)


class TestPrecommitExportBuildCov(unittest.TestCase):
    """Couvre les branches restantes de git_precommit, export_api et build_api."""

    def test_git_precommit_helpers_and_fallback_url_repair(self) -> None:
        """Vérifie le filtrage, la condensation de tests et le repli fix_urls."""
        self.assertTrue(is_noisy_diff_file("vendor/bundle.min.js"))
        self.assertFalse(is_noisy_diff_file("src/app.py"))

        long_test_file: str = "\n".join(
            [f"def test_case_{i}(): pass" for i in range(45)] + ["x = 1234567890"] * 300
        )
        summary: str = summarize_untracked_test(
            "tests/test_bench_tool.py", long_test_file
        )
        self.assertIn("Résumé nouveau fichier de tests", summary)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            valid = filter_valid_git_paths(
                tmp, ["", "/abs.py", "ok.py"], lambda _c, _r: True
            )
            self.assertEqual(valid, ["ok.py"])

            bad_py = root / "bad_enc.py"
            bad_py.write_bytes(b"\xff\xfe\xfd")
            self.assertEqual(
                normalize_modified_text_files(
                    tmp,
                    lambda *_a, **_kw: None,
                    lambda _c, _r: True,
                    ["bad_enc.py", "skip.bin"],
                ),
                0,
            )

            with patch.dict(sys.modules, {"tests_runner.url_fixer": None}):
                repair_urls_before_commit(root)

            def fake_no_head(cmd, **_kw):
                """Simule un dépôt sans commit HEAD avec diff working tree."""
                if "rev-parse" in cmd:
                    return type("R", (), {"returncode": 1, "stdout": ""})()
                return type("R", (), {"returncode": 0, "stdout": "+diff_line\n"})()

            diffs = collect_tracked_diff(tmp, ["a.py"], fake_no_head)
            self.assertTrue(any("WORKING TREE" in d for d in diffs))

    def test_export_api_and_build_api_edge_cases(self) -> None:
        """Vérifie les méthodes utilitaires et cas d'erreur de export_api et build_api."""
        self.assertEqual(ProjectExportRunner.estimate_tokens(""), 0)
        self.assertEqual(ProjectExportRunner.estimate_tokens("abcd"), 1)
        self.assertEqual(ProjectExportRunner.normalize_mode("INVALID"), "full")
        self.assertEqual(ProjectExportRunner.normalize_mode("SKELETON"), "skeleton")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            sub_proj = root / "tools" / "ChromeAI"
            sub_proj.mkdir(parents=True)
            exp_dir = root / "site-packages"
            (exp_dir / "project_exporter").mkdir(parents=True)

            runner = ProjectExportRunner(target_dir="tools/ChromeAI")
            self.assertEqual(
                runner.compute_project_label(str(sub_proj.resolve()), str(exp_dir)),
                "tools/ChromeAI",
            )
            self.assertEqual(
                runner.compute_path_prefix(str(sub_proj.resolve()), str(exp_dir)),
                "tools/ChromeAI",
            )
            self.assertTrue(
                runner._resolve_config_file(str(exp_dir)).endswith("config.ini")
            )

            isolated = root / "isolated"
            isolated.mkdir()
            (isolated / "folder_a").mkdir()
            iso_runner = ProjectExportRunner(target_dir=str(isolated))
            with patch.object(iso_runner, "resolve_exporter_dir", return_value=None):
                self.assertEqual(iso_runner.list_top_folders(), ["folder_a"])
                ok_e, _, err_e, _ = iso_runner.run_export()
                self.assertFalse(ok_e)
                self.assertIn("introuvable", err_e)

            with patch.object(
                iso_runner, "resolve_exporter_dir", return_value=str(exp_dir)
            ):
                with patch.object(
                    iso_runner, "_run", side_effect=ValueError("json invalide")
                ):
                    ok_p, _, err_p = iso_runner.preview_all_modes()
                    self.assertFalse(ok_p)
                    self.assertIn("json invalide", err_p)
                with patch.object(
                    iso_runner, "_run", side_effect=RuntimeError("boom export")
                ):
                    ok_re, _, err_re, _ = iso_runner.run_export()
                    self.assertFalse(ok_re)
                    self.assertIn("boom export", err_re)

            bld = PackageBuildRunner(str(isolated), lambda *_a: True)
            ok_s, err_s, code_s = bld.start_streaming()
            self.assertFalse(ok_s)
            self.assertEqual(code_s, 404)
            with patch.object(
                bld, "resolve_build_script", return_value=str(isolated / "b.py")
            ):
                with patch.object(bld, "_run", side_effect=OSError("exec fail")):
                    ok_r, err_r, code_r = bld.run_build()
                    self.assertFalse(ok_r)
                    self.assertEqual(code_r, 500)
                    self.assertIn("exec fail", err_r)


if __name__ == "__main__":
    unittest.main()

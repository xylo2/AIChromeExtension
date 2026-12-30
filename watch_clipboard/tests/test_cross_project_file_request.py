# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour la résolution multi-projets des fichiers cités (3.36, 3.37, 3.45)."""

import os
import tempfile
import unittest
from clipboard_watcher.file_request_resolver import RequestedFilesResolver


def _is_within(cand: str, roots: list[str]) -> bool:
    """Vérifie que cand reste strictement sous l'une des racines autorisées."""
    cand_norm: str = os.path.normcase(os.path.realpath(cand))
    for root in roots:
        root_norm: str = os.path.normcase(os.path.realpath(root))
        try:
            if (
                os.path.commonpath([root_norm, cand_norm]) == root_norm
                and cand_norm != root_norm
            ):
                return True
        except ValueError:
            continue
    return False


class TestCrossProjectFileRequest(unittest.TestCase):
    """Vérifie la résolution des chemins préfixés et le repli inter-projets."""

    def test_resolves_files_across_multiple_workspace_projects(self) -> None:
        """Résout AnonVault/TODO.md, tools/... et ../DesktopAppKit/... ensemble."""
        with tempfile.TemporaryDirectory() as ws_root:
            anon_dir: str = os.path.join(ws_root, "AnonVault")
            tools_dir: str = os.path.join(ws_root, "tools")
            kit_dir: str = os.path.join(ws_root, "DesktopAppKit", "desktop_app_kit")
            os.makedirs(os.path.join(anon_dir, "docs"), exist_ok=True)
            os.makedirs(os.path.join(tools_dir, "tests"), exist_ok=True)
            os.makedirs(kit_dir, exist_ok=True)
            with open(os.path.join(anon_dir, "TODO.md"), "w", encoding="utf-8") as f1:
                f1.write("# TODO AnonVault\n")
            with open(
                os.path.join(tools_dir, "JOURNAL_REORIENTATIONS_IA.md"),
                "w",
                encoding="utf-8",
            ) as f2:
                f2.write("# Journal\n")
            with open(
                os.path.join(kit_dir, "widgets.py"), "w", encoding="utf-8"
            ) as f_kit:
                f_kit.write("class Widget:\n    pass\n")
            with open(
                os.path.join(tools_dir, "tests", "test_journal.py"),
                "w",
                encoding="utf-8",
            ) as f3:
                f3.write("# test JOURNAL_REORIENTATIONS_IA\n")

            resolver = RequestedFilesResolver(ws_root, anon_dir, _is_within)
            res = resolver.resolve_and_bundle(
                [
                    "AnonVault/TODO.md",
                    "tools/JOURNAL_REORIENTATIONS_IA.md",
                    "../DesktopAppKit/desktop_app_kit/widgets.py",
                    "../outside.txt",
                    "../../secret.txt",
                ],
                include_tests=True,
            )
            self.assertTrue(res["ok"])
            self.assertEqual(
                res["found_paths"],
                [
                    "AnonVault/TODO.md",
                    "tools/JOURNAL_REORIENTATIONS_IA.md",
                    "DesktopAppKit/desktop_app_kit/widgets.py",
                ],
            )
            self.assertIn("tools/tests/test_journal.py", res["related_test_paths"])
            self.assertEqual(
                res["missing_paths"], ["../outside.txt", "../../secret.txt"]
            )
            self.assertIn("--- tools/JOURNAL_REORIENTATIONS_IA.md ---", res["content"])

    def test_falls_back_to_sibling_projects_and_suggests_project(self) -> None:
        """Retrouve les fichiers dans un projet frère et suggère le projet cible (3.45)."""
        with tempfile.TemporaryDirectory() as ws_root:
            tools_dir: str = os.path.join(ws_root, "tools")
            anon_dir: str = os.path.join(ws_root, "AnonVault", "src")
            os.makedirs(tools_dir, exist_ok=True)
            os.makedirs(anon_dir, exist_ok=True)
            with open(
                os.path.join(tools_dir, "README.md"), "w", encoding="utf-8"
            ) as f_t:
                f_t.write("# tools\n")
            with open(
                os.path.join(anon_dir, "vault_core.py"), "w", encoding="utf-8"
            ) as f_a:
                f_a.write("def unlock():\n    return True\n")

            resolver = RequestedFilesResolver(ws_root, tools_dir, _is_within)
            res = resolver.resolve_and_bundle(["src/vault_core.py", "inexistant.py"])
            self.assertTrue(res["ok"])
            self.assertEqual(res["found_paths"], ["AnonVault/src/vault_core.py"])
            self.assertEqual(res["missing_paths"], ["inexistant.py"])
            self.assertEqual(res["suggested_project"], "AnonVault")
            self.assertIn("--- AnonVault/src/vault_core.py ---", res["content"])


if __name__ == "__main__":
    unittest.main()

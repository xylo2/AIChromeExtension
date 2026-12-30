# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires vérifiant l'intégrité des pyproject.toml et du pré-commit URL."""

from pathlib import Path
import shutil
import tempfile
import tomllib
import unittest

from clipboard_watcher.git_precommit import repair_urls_before_commit


class TestPyprojectConfig(unittest.TestCase):
    """Vérifie le contenu des pyproject.toml et leur préservation au pré-commit."""

    def test_pyproject_dependencies_and_precommit_url_preservation(self) -> None:
        """Garantit les URLs Git des dépendances même après repair_urls."""
        tools_root: Path = Path(__file__).resolve().parents[2]
        gh_host: str = ".".join(("github", "com"))
        gh_base: str = f"git+https://{gh_host}/xylo2/"
        for sub_name in ("watch_clipboard", "ChromeAI-Assistant"):
            pyproject_path: Path = tools_root / sub_name / "pyproject.toml"
            self.assertTrue(
                pyproject_path.is_file(), f"Fichier introuvable : {pyproject_path}"
            )
            data = tomllib.loads(pyproject_path.read_text(encoding="utf-8"))
            deps: list[str] = data.get("project", {}).get("dependencies", [])
            self.assertIn(f"tests-runner @ {gh_base}TestsRunner.git", deps)
            if sub_name == "watch_clipboard":
                self.assertIn(f"project-exporter @ {gh_base}ProjectExporter.git", deps)

            with tempfile.TemporaryDirectory() as tmp_dir:
                tmp_root = Path(tmp_dir)
                shutil.copy2(pyproject_path, tmp_root / "pyproject.toml")
                repair_urls_before_commit(tmp_root)
                repaired = tomllib.loads(
                    (tmp_root / "pyproject.toml").read_text(encoding="utf-8")
                )
                repaired_deps: list[str] = repaired.get("project", {}).get(
                    "dependencies", []
                )
                self.assertEqual(repaired_deps, deps)


if __name__ == "__main__":
    unittest.main()

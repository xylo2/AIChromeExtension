# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour ClipboardBlockParser et l'intégration ProjectExporter."""

import os
import tempfile
import unittest

from clipboard_watcher.export_api import ProjectExportRunner
from clipboard_watcher.parser import ClipboardBlockParser


class TestParserAndExporterCov(unittest.TestCase):
    """Vérifie ClipboardBlockParser et la résolution du dépôt frère ProjectExporter."""

    def test_clipboard_block_parser_files_parts_and_commit(self) -> None:
        """Vérifie l'extraction de blocs FILE, FILE_PART et COMMIT_MESSAGE."""
        ticks: str = chr(96) * 3
        commit_raw: str = (
            f"\n{ticks}text\n"
            "=== COMMIT_MESSAGE ===\n"
            "Titre du commit\n\n"
            "Corps détaillé\n"
            "=== END_FILE ===\n"
            f"{ticks}\n"
        )
        msg = ClipboardBlockParser.parse_commit_message(commit_raw)
        self.assertEqual(msg, "Titre du commit\n\nCorps détaillé")
        self.assertIsNone(ClipboardBlockParser.parse_commit_message("sans balise"))

        blocks_raw: str = (
            f"=== FILE: pkg/a.py ===\n{ticks}python\nx = 1\n{ticks}\n=== END_FILE ===\n"
            "=== FILE_PART: pkg/b.py | 1/2 ===\ny = 2\n"
            "=== FILE_PART: pkg/b.py | 2/2 ===\nz = 3\n"
        )
        parsed = ClipboardBlockParser.parse_blocks(blocks_raw)
        self.assertEqual(len(parsed), 3)
        self.assertEqual(parsed[0], ("pkg/a.py", "x = 1", None))
        self.assertEqual(parsed[1], ("pkg/b.py", "y = 2", (1, 2)))
        self.assertEqual(parsed[2], ("pkg/b.py", "z = 3", (2, 2)))

    def test_resolve_sibling_project_exporter_repo(self) -> None:
        """Vérifie que ProjectExportRunner détecte ProjectExporter/src et son config.ini."""
        with tempfile.TemporaryDirectory() as ws:
            pkg_dir = os.path.join(ws, "ProjectExporter", "src", "project_exporter")
            os.makedirs(pkg_dir)
            ini_path = os.path.join(ws, "ProjectExporter", "config.ini")
            with open(ini_path, "w", encoding="utf-8") as f_ini:
                f_ini.write("[export]\n")
            app_dir = os.path.join(ws, "AppA")
            os.makedirs(app_dir)
            runner = ProjectExportRunner(target_dir=app_dir)
            resolved = runner.resolve_exporter_dir()
            self.assertEqual(resolved, os.path.realpath(os.path.join(ws, "ProjectExporter", "src")))
            assert resolved is not None
            self.assertEqual(runner._resolve_config_file(resolved), os.path.realpath(ini_path))


if __name__ == "__main__":
    unittest.main()

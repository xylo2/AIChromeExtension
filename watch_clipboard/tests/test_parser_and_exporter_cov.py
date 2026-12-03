# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour ClipboardBlockParser et project_exporter."""

import logging
import os
from pathlib import Path
import sys
import tempfile
import unittest

from clipboard_watcher.parser import ClipboardBlockParser

_EXPORT_ROOT: str = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "export")
)
if _EXPORT_ROOT not in sys.path:
    sys.path.insert(0, _EXPORT_ROOT)

from project_exporter.config import ExporterConfig  # noqa: E402
from project_exporter.exporter import ProjectExporter  # noqa: E402
from project_exporter.gitignore import GitignoreManager, GitignoreRule  # noqa: E402
from project_exporter.skeleton import (  # noqa: E402
    collect_sibling_interface_docs,
    extract_skeleton,
)


class TestParserAndExporterCov(unittest.TestCase):
    """Vérifie ClipboardBlockParser et les modules project_exporter."""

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
    def test_project_exporter_config_gitignore_and_skeleton(self) -> None:
        """Vérifie ExporterConfig, GitignoreRule, skeleton et ProjectExporter."""
        logger = logging.getLogger("cov_exp")
        logger.addHandler(logging.NullHandler())
        py_src: str = (
            "import os\n\n"
            "class Demo:\n"
            "    def run(self) -> int:\n"
            "        return 1\n\n"
            "def top() -> None:\n"
            "    pass\n"
        )
        skel_py: str = extract_skeleton(".py", py_src)
        self.assertIn("def run(self) -> int: ...", skel_py)
        self.assertIn("def top() -> None: ...", skel_py)
        self.assertEqual(extract_skeleton(".txt", "brut"), "brut")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            proj = root / "AppA"
            proj.mkdir()
            (proj / ".gitignore").write_text("*.tmp\n!keep.tmp\n", encoding="utf-8")
            (proj / "skip.tmp").write_text("no", encoding="utf-8")
            (proj / "keep.tmp").write_text("yes", encoding="utf-8")
            (proj / "main.py").write_text(py_src, encoding="utf-8")

            sib_docs = root / "LibB" / "docs"
            sib_docs.mkdir(parents=True)
            (sib_docs / "LIBB_INTERFACE.md").write_text("# Contrat\n", encoding="utf-8")

            gi = GitignoreManager(proj, logger, enabled=True)
            gi.register_directory(proj)
            self.assertTrue(gi.is_ignored(proj / "skip.tmp"))
            self.assertFalse(gi.is_ignored(proj / "keep.tmp"))
            self.assertFalse(GitignoreRule("sub/").matches("sub", is_dir=False))

            cfg = ExporterConfig(root / "missing.ini", logger)
            cfg.included_extensions.add(".tmp")
            out_file = root / "out.txt"
            exp = ProjectExporter(
                proj, cfg, out_file, root / "export_project.py", logger,
                export_mode="skeleton", path_prefix="AppA",
            )
            cnt: int = exp.export()
            self.assertEqual(cnt, 3)
            exported_txt: str = out_file.read_text(encoding="utf-8")
            self.assertIn("--- AppA/main.py ---", exported_txt)
            self.assertIn("LIBB_INTERFACE.md", exported_txt)
            docs_list = collect_sibling_interface_docs(
                proj, set(), lambda p: p, lambda p: p.read_text(encoding="utf-8")
            )
            self.assertEqual(len(docs_list), 1)


if __name__ == "__main__":
    unittest.main()

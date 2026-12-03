# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires de validation des chemins projets dans le workspace."""

import os
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler, UnsafePathError
from clipboard_watcher.config import WatcherConfig


class TestMultiProjectRouting(unittest.TestCase):
    """Vérifie la résolution et le rejet des chemins selon les projets du workspace."""

    def test_unprefixed_path_routed_to_active_project(self) -> None:
        """Un chemin préfixé par un projet valide est accepté et un chemin inconnu est rejeté."""
        with tempfile.TemporaryDirectory() as tmp:
            anon_dir: str = os.path.join(tmp, "AnonVault")
            tools_dir: str = os.path.join(tmp, "tools")
            os.makedirs(anon_dir)
            os.makedirs(tools_dir)

            assembler = FileAssembler(base_dir=tmp, config=WatcherConfig())
            assembler.set_active_project("AnonVault")
            self.assertEqual(assembler.active_project, "AnonVault")

            with self.assertRaises(UnsafePathError):
                assembler.resolve_target_path("doc_anonymizer/demo.py")

            prefixed: str = assembler.resolve_target_path("AnonVault/doc_anonymizer/demo.py")
            self.assertEqual(
                prefixed,
                os.path.realpath(os.path.join(anon_dir, "doc_anonymizer", "demo.py")),
            )

            other_proj: str = assembler.resolve_target_path("tools/run_all_tests.py")
            self.assertEqual(
                other_proj,
                os.path.realpath(os.path.join(tools_dir, "run_all_tests.py")),
            )


if __name__ == "__main__":
    unittest.main()

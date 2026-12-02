# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires du routage automatique vers le sous-projet actif."""

import os
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig


class TestMultiProjectRouting(unittest.TestCase):
    """Vérifie la résolution des chemins avec et sans préfixe projet."""

    def test_unprefixed_path_routed_to_active_project(self) -> None:
        """Un chemin sans préfixe est routé vers active_project sans double préfixe."""
        with tempfile.TemporaryDirectory() as tmp:
            anon_dir: str = os.path.join(tmp, "AnonVault")
            tools_dir: str = os.path.join(tmp, "tools")
            os.makedirs(anon_dir)
            os.makedirs(tools_dir)

            assembler = FileAssembler(base_dir=tmp, config=WatcherConfig())
            assembler.set_active_project("AnonVault")
            self.assertEqual(assembler.active_project, "AnonVault")

            unprefixed: str = assembler.resolve_target_path("doc_anonymizer/demo.py")
            self.assertEqual(
                unprefixed,
                os.path.realpath(os.path.join(anon_dir, "doc_anonymizer", "demo.py")),
            )

            already_prefixed: str = assembler.resolve_target_path("AnonVault/doc_anonymizer/demo.py")
            self.assertEqual(already_prefixed, unprefixed)

            other_proj: str = assembler.resolve_target_path("tools/run_all_tests.py")
            self.assertEqual(
                other_proj,
                os.path.realpath(os.path.join(tools_dir, "run_all_tests.py")),
            )


if __name__ == "__main__":
    unittest.main()

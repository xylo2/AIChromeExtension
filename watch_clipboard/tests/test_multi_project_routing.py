# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires de validation des chemins projets et d'isolation concurrente par projet."""

import os
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler, UnsafePathError
from clipboard_watcher.build_api import PackageBuildRunner
from clipboard_watcher.config import WatcherConfig
from clipboard_watcher.test_runner_api import LiveTestManager


class TestMultiProjectRouting(unittest.TestCase):
    """Vérifie la résolution des chemins et l'isolation des états de tests/build par projet."""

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

            prefixed: str = assembler.resolve_target_path(
                "AnonVault/doc_anonymizer/demo.py"
            )
            self.assertEqual(
                prefixed,
                os.path.realpath(os.path.join(anon_dir, "doc_anonymizer", "demo.py")),
            )

            other_proj: str = assembler.resolve_target_path("tools/run_all_tests.py")
            self.assertEqual(
                other_proj,
                os.path.realpath(os.path.join(tools_dir, "run_all_tests.py")),
            )

    def test_concurrent_test_and_build_states_isolated_by_project(self) -> None:
        """Deux projets distincts maintiennent leurs flux tests/build sans collision (5.8)."""
        mgr = LiveTestManager()
        self.assertTrue(mgr.try_begin(project="ProjA"))
        self.assertTrue(mgr.try_begin(project="ProjB"))
        self.assertFalse(mgr.try_begin(project="ProjA"))

        mgr._state_for("ProjA")["lines"].append("test_a ... ok\n")
        mgr._state_for("ProjB")["lines"].append("test_b ... FAIL\n")
        snap_a = mgr.get_stream_snapshot(0, project="ProjA")
        snap_b = mgr.get_stream_snapshot(0, project="ProjB")
        self.assertEqual(snap_a["chunk"], "test_a ... ok\n")
        self.assertEqual(snap_b["chunk"], "test_b ... FAIL\n")

        ok_stop_a, _ = mgr.stop(project="ProjA")
        self.assertTrue(ok_stop_a)
        self.assertTrue(mgr.get_stream_snapshot(0, project="ProjA")["stopped"])
        self.assertFalse(mgr.get_stream_snapshot(0, project="ProjB")["stopped"])

        with tempfile.TemporaryDirectory() as tmp:
            b_a = PackageBuildRunner(tmp, lambda *_a: True, project="ProjA")
            b_b = PackageBuildRunner(tmp, lambda *_a: True, project="ProjB")
            b_a._state_for("ProjA")["lines"].append("build_a\n")
            b_b._state_for("ProjB")["lines"].append("build_b\n")
            self.assertEqual(
                b_a.get_stream_snapshot(0, project="ProjA")["chunk"], "build_a\n"
            )
            self.assertEqual(
                b_b.get_stream_snapshot(0, project="ProjB")["chunk"], "build_b\n"
            )


if __name__ == "__main__":
    unittest.main()

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

import os
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig


class TestPartBatchReset(unittest.TestCase):
    """Vérifie le rehaussement dynamique de N, la purge sur 1/N et la réutilisation des .partK."""

    def test_changing_total_parts_purges_stale_parts_before_assembly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)

            for idx in range(1, 5):
                asm.process_text(f"=== FILE_PART: app/demo.py | {idx}/4 ===\nOLD_{idx} = {idx}\n")

            target_file = os.path.join(tmp_dir, "app", "demo.py")
            with open(target_file, "r", encoding="utf-8") as f_old:
                self.assertIn("OLD_4 = 4", f_old.read())

            asm.process_text("=== FILE_PART: app/demo.py | 1/3 ===\nNEW_1 = 1\n")
            assert asm.last_event is not None
            self.assertTrue(asm.last_event.startswith("[ATTENTE]"))
            with open(target_file, "r", encoding="utf-8") as f_mid:
                self.assertNotIn("NEW_1 = 1", f_mid.read())

            asm.process_text("=== FILE_PART: app/demo.py | 2/3 ===\nNEW_2 = 2\n")
            asm.process_text("=== FILE_PART: app/demo.py | 3/3 ===\nNEW_3 = 3\n")
            with open(target_file, "r", encoding="utf-8") as f_new:
                final_txt = f_new.read()
            self.assertEqual(final_txt, "NEW_1 = 1\nNEW_2 = 2\nNEW_3 = 3\n")
    def test_increasing_total_parts_keeps_existing_parts_and_allows_partial_patch(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)

            asm.process_text("=== FILE_PART: app/grow.py | 1/3 ===\nP1 = 1\n")
            asm.process_text("=== FILE_PART: app/grow.py | 2/3 ===\nP2 = 2\n")
            asm.process_text("=== FILE_PART: app/grow.py | 3/4 ===\nP3 = 3\n")
            assert asm.last_event is not None
            self.assertIn("[ATTENTE]", asm.last_event)
            self.assertIn("manque [4]", asm.last_event)

            asm.process_text("=== FILE_PART: app/grow.py | 4/4 ===\nP4 = 4\n")
            target_file = os.path.join(tmp_dir, "app", "grow.py")
            with open(target_file, "r", encoding="utf-8") as f_out:
                self.assertEqual(f_out.read(), "P1 = 1\nP2 = 2\nP3 = 3\nP4 = 4\n")

            asm.process_text("=== FILE_PART: app/grow.py | 2/4 ===\nP2 = 200\n")
            with open(target_file, "r", encoding="utf-8") as f_patched:
                self.assertEqual(f_patched.read(), "P1 = 1\nP2 = 200\nP3 = 3\nP4 = 4\n")

    def test_receiving_part_1_with_same_total_purges_stale_parts(self) -> None:
        """Réception de 1/N avec N inchangé purge les anciens .part2..partN (3.62)."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            cfg = WatcherConfig(config_path="missing.ini")
            asm = FileAssembler(base_dir=tmp_dir, config=cfg)

            for idx in range(1, 4):
                asm.process_text(f"=== FILE_PART: app/same.py | {idx}/3 ===\nV1_{idx} = {idx}\n")

            target_file = os.path.join(tmp_dir, "app", "same.py")
            with open(target_file, "r", encoding="utf-8") as f_v1:
                self.assertEqual(f_v1.read(), "V1_1 = 1\nV1_2 = 2\nV1_3 = 3\n")

            asm.process_text("=== FILE_PART: app/same.py | 1/3 ===\nV2_1 = 10\n")
            assert asm.last_event is not None
            self.assertTrue(asm.last_event.startswith("[ATTENTE]"))
            self.assertIn("manque [2, 3]", asm.last_event)
            with open(target_file, "r", encoding="utf-8") as f_unmodified:
                self.assertEqual(f_unmodified.read(), "V1_1 = 1\nV1_2 = 2\nV1_3 = 3\n")

            asm.process_text("=== FILE_PART: app/same.py | 2/3 ===\nV2_2 = 20\n")
            asm.process_text("=== FILE_PART: app/same.py | 3/3 ===\nV2_3 = 30\n")
            with open(target_file, "r", encoding="utf-8") as f_v2:
                self.assertEqual(f_v2.read(), "V2_1 = 10\nV2_2 = 20\nV2_3 = 30\n")


if __name__ == "__main__":
    unittest.main()

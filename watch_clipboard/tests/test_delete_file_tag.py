# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour la suppression sécurisée === DELETE_FILE: ... ===."""

import os
import tempfile
import unittest
from clipboard_watcher.assembler import FileAssembler
from clipboard_watcher.config import WatcherConfig


class TestDeleteFileTag(unittest.TestCase):
    """Vérifie DELETE_FILE : sauvegarde .prev, restauration, verrou 🔒 et garde-fous."""

    def test_delete_file_backs_up_to_prev_and_supports_restore(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            asm.process_text(
                "=== FILE: pkg/obsolete.py ===\nOLD_CONST = 99\n=== END_FILE ===\n"
            )
            target = os.path.join(tmp_dir, "pkg", "obsolete.py")
            self.assertTrue(os.path.isfile(target))

            del_payload = "=== DELETE_FILE: pkg/obsolete.py ===\n=== END_FILE ===\n"
            self.assertTrue(asm.has_file_tags(del_payload))
            self.assertEqual(asm.process_text(del_payload), 1)
            self.assertFalse(os.path.exists(target))
            self.assertEqual(asm.last_event, "[SUPPRIMÉ] pkg/obsolete.py")
            self.assertIn("pkg/obsolete.py", asm.list_recent_prev_files())

            ok_rest, _ = asm.protection.restore_from_prev(
                "pkg/obsolete.py", assembler=asm
            )
            self.assertTrue(ok_rest)
            self.assertTrue(os.path.isfile(target))
            with open(target, "r", encoding="utf-8") as f_in:
                self.assertEqual(f_in.read(), "OLD_CONST = 99\n")

    def test_delete_file_respects_lock_and_blocks_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(
                base_dir=tmp_dir, config=WatcherConfig(config_path="missing.ini")
            )
            asm.process_text(
                "=== FILE: pkg/locked.py ===\nKEEP = True\n=== END_FILE ===\n"
            )
            target = os.path.join(tmp_dir, "pkg", "locked.py")
            asm.protection.toggle_lock("pkg/locked.py", assembler=asm)

            self.assertEqual(
                asm.process_text("=== DELETE_FILE: pkg/locked.py ===\n"), 1
            )
            self.assertTrue(os.path.isfile(target))
            self.assertEqual(
                asm.last_event, "[VERROUILLÉ] pkg/locked.py (suppression bloquée 🔒)"
            )

            self.assertEqual(
                asm.process_text("=== DELETE_FILE: ../outside.py ===\n"), 0
            )
            assert asm.last_event is not None
            self.assertTrue(asm.last_event.startswith("[BLOQUÉ]"))

            self.assertEqual(
                asm.process_text("=== DELETE_FILE: pkg/already_gone.py ===\n"), 1
            )
            self.assertEqual(
                asm.last_event, "[SUPPRIMÉ] pkg/already_gone.py (déjà absent)"
            )


if __name__ == "__main__":
    unittest.main()

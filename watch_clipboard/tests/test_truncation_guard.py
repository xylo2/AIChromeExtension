# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires du blocage préventif des troncatures IA ([TRUNC])."""

import os
import sys
import tempfile
import unittest

WATCH_CLIP_ROOT: str = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if WATCH_CLIP_ROOT not in sys.path:
    sys.path.insert(0, WATCH_CLIP_ROOT)

from clipboard_watcher.assembler import FileAssembler  # noqa: E402
from clipboard_watcher.config import WatcherConfig  # noqa: E402


class TestTruncationGuard(unittest.TestCase):
    """Vérifie que les fichiers tronqués sont bloqués avant écriture sur disque."""

    def test_blocks_truncated_single_and_partial_files(self) -> None:
        """Bloque FILE et FILE_PART avec ellipse commentaire sans écraser l'existant."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(tmp_dir, WatcherConfig())
            target = os.path.join(tmp_dir, "app.py")
            with open(target, "w", encoding="utf-8") as f_orig:
                f_orig.write("def ok():\n    return 42\n")

            payload = "=== FILE: app.py ===\ndef ok():\n    # ... rest of code\n=== END_FILE ===\n"
            asm.process_text(payload)
            with open(target, "r", encoding="utf-8") as f_chk:
                self.assertEqual(f_chk.read(), "def ok():\n    return 42\n")
            self.assertTrue((asm.last_event or "").startswith("[TRUNC] app.py"))
            self.assertIsNotNone(asm.last_syntax_error)
            self.assertEqual(asm.last_syntax_error.get("kind"), "truncation")

            part1 = (
                "=== FILE_PART: mod.js | 1/2 ===\nfunction a() {\n=== END_FILE ===\n"
            )
            part2 = "=== FILE_PART: mod.js | 2/2 ===\n  // ... existing code\n}\n=== END_FILE ===\n"
            asm.process_text(part1)
            asm.process_text(part2)
            self.assertFalse(os.path.exists(os.path.join(tmp_dir, "mod.js")))
            self.assertTrue((asm.last_event or "").startswith("[TRUNC] mod.js"))
            self.assertFalse(os.path.exists(os.path.join(asm.temp_dir, "mod.js.part1")))

    def test_allows_valid_ellipsis_in_strings_and_docstrings(self) -> None:
        """Autorise les points de suspension légitimes dans les chaînes ou docstrings."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            asm = FileAssembler(tmp_dir, WatcherConfig())
            code = '=== FILE: clean.py ===\ndef greet() -> str:\n    """Retourne ..."""\n    return "Chargement..."\n=== END_FILE ===\n'
            asm.process_text(code)
            self.assertTrue(os.path.isfile(os.path.join(tmp_dir, "clean.py")))
            self.assertEqual(asm.last_event, "[OK] clean.py")
            self.assertIsNone(asm.last_syntax_error)


if __name__ == "__main__":
    unittest.main()

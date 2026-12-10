# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A

"""Tests unitaires de journal_api et des évolutions Git Lot D (3.72, 3.75, 3.25, 3.21)."""

from datetime import datetime
import os
import tempfile
import unittest
from unittest.mock import MagicMock

from clipboard_watcher.git_api import GitOperations
from clipboard_watcher.journal_api import apply_journal_entry_to_file


SAMPLE_JOURNAL = """# Journal des réorientations et écarts de l'IA

| Date & Heure | Durée | IA utilisée | Projet | Tests KO (vrai bug) | Tests KO (test à revoir) | Non-respect découpage <= 75 lignes | Dérive fonctionnelle / UX / Perte de contexte | Plantages IA | Code compacté / illisible | Suppression tests / contournement | Micro-décision non validée | Total session |
| :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **2026-12-10 10:00** | ~10 min | IA Web | `tools` | 1 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | **3** |
| **Cumul** | — | — | — | **1** | **0** | **0** | **2** | **0** | **0** | **0** | **0** | **3** |

## Session 2026-12-10 10:00 — Initial (`tools`, durée : ~10 min)
- **IA** : IA Web — **Durée** : ~10 min
- **Réorientations & écarts constatés** :
  - 2 dérives initiales.
"""


class TestJournalAndGitLotD(unittest.TestCase):
    """Vérifie l'idempotence de journal_api et les garde-fous Git du Lot D."""

    def test_journal_entry_insert_and_idempotent_update(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            j_path: str = os.path.join(tmp, "JOURNAL_REORIENTATIONS_IA.md")
            with open(j_path, "w", encoding="utf-8") as f_out:
                f_out.write(SAMPLE_JOURNAL)
            entry_1: str = (
                "=== JOURNAL_ENTRY ===\n"
                "session_start: 2026-12-10 15:30\n"
                "ia: Antigravity CLI\n"
                "projet: tools\n"
                "titre: Lot D\n"
                "categories: 0, 1, 0, 1, 0, 0, 0, 0\n"
                "details:\n"
                "- Correction test.\n"
                "=== END_JOURNAL ==="
            )
            ok1, meta1, err1 = apply_journal_entry_to_file(j_path, entry_1, now=datetime(2026, 12, 10, 15, 50))
            self.assertTrue(ok1, err1)
            self.assertEqual(meta1["duration"], "~20 min")
            entry_2: str = entry_1.replace("categories: 0, 1, 0, 1, 0, 0, 0, 0", "categories: 0, 2, 0, 0, 0, 0, 0, 0")
            ok2, meta2, _ = apply_journal_entry_to_file(j_path, entry_2, now=datetime(2026, 12, 10, 15, 55))
            self.assertTrue(ok2)
            self.assertEqual(meta2["duration"], "~25 min")
            with open(j_path, "r", encoding="utf-8") as f_in:
                content: str = f_in.read()
            self.assertEqual(content.count("**2026-12-10 15:30**"), 1)
            self.assertEqual(content.count("## Session 2026-12-10 15:30"), 1)
            self.assertIn("| **Cumul** | — | — | — | **1** | **2** | **0** | **2** | **0** | **0** | **0** | **0** | **5** |", content)

    def test_git_commit_refuses_invalid_scoped_files_and_resolves_ci_url(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ops = GitOperations(
                tmp,
                lambda p, roots: os.path.realpath(p).startswith(os.path.realpath(tmp)),
                find_git_root_fn=lambda: tmp,
            )
            ops._run = MagicMock(return_value=MagicMock(returncode=0, stdout="https://github.com/acme/tools.git\n", stderr=""))
            ok_c, err_c = ops.commit_and_push("commit", message="feat: test", files=["../hors_workspace.py"])
            self.assertFalse(ok_c)
            self.assertIn("Aucun fichier valide", err_c)
            self.assertEqual(ops.resolve_ci_url("origin"), "https://github.com/acme/tools/actions")
            ops._run = MagicMock(return_value=MagicMock(returncode=0, stdout="git@github.com:acme/tools.git\n", stderr=""))
            self.assertEqual(ops.resolve_ci_url("origin"), "https://github.com/acme/tools/actions")


if __name__ == "__main__":
    unittest.main()

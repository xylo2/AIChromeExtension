# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Tests unitaires pour prompt_templates_api.py."""

import os
import tempfile
import unittest
from clipboard_watcher.prompt_templates_api import (
    load_prompt_templates,
    resolve_extension_prompts_dir,
)


def _is_within(cand: str, roots: list[str]) -> bool:
    """Vérifie que cand reste strictement sous roots."""
    c_norm = os.path.normcase(os.path.realpath(cand))
    for r in roots:
        r_norm = os.path.normcase(os.path.realpath(r))
        if os.path.commonpath([r_norm, c_norm]) == r_norm and c_norm != r_norm:
            return True
    return False


class TestPromptTemplatesApi(unittest.TestCase):
    """Vérifie le chargement et la fusion des consignes .md/.txt."""

    def test_load_and_override_project_prompts(self) -> None:
        """Charge ChromeAI/prompts et applique les surcharges du projet actif."""
        with tempfile.TemporaryDirectory() as tmp:
            ext_prompts = os.path.join(tmp, "MonOutilRenomme", "ChromeAI", "prompts")
            proj_dir = os.path.join(tmp, "MonProjet")
            proj_prompts = os.path.join(proj_dir, "prompts")
            os.makedirs(ext_prompts)
            os.makedirs(os.path.join(ext_prompts, "auto"))
            os.makedirs(proj_prompts)
            with open(
                os.path.join(ext_prompts, "01_regle.md"), "w", encoding="utf-8"
            ) as f1:
                f1.write("# Règle 1\nContenu initial.")
            with open(
                os.path.join(ext_prompts, "auto", "fix_syntax.md"),
                "w",
                encoding="utf-8",
            ) as f2:
                f2.write("# Fix Auto\nPrompt {file}.")
            with open(
                os.path.join(proj_prompts, "01_regle.md"), "w", encoding="utf-8"
            ) as f3:
                f3.write("# Règle Projet\nSurcharge locale.")
            with open(
                os.path.join(proj_prompts, "02_extra.txt"), "w", encoding="utf-8"
            ) as f4:
                f4.write("Texte brut sans titre")

            self.assertEqual(
                resolve_extension_prompts_dir(tmp), os.path.realpath(ext_prompts)
            )
            items = load_prompt_templates(tmp, proj_dir, _is_within)
            by_id = {it["id"]: it for it in items}
            self.assertEqual(by_id["01_regle"]["label"], "Règle Projet")
            self.assertEqual(by_id["01_regle"]["content"], "Surcharge locale.")
            self.assertEqual(by_id["fix_syntax"]["kind"], "auto")
            self.assertEqual(by_id["02_extra"]["kind"], "manual")


if __name__ == "__main__":
    unittest.main()

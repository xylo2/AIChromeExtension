# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Sauvegarde .prev avant écrasement, diff unifié et restauration de fichiers."""

import difflib
import os
import shutil
from typing import Any, Callable, List, Optional, Tuple


class FileProtectionManager:
    """Gère les sauvegardes .prev dans .watch_clipboard, le diff unifié et la restauration."""

    def __init__(
        self,
        base_dir: str,
        temp_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
        encoding: str = "utf-8",
    ) -> None:
        """Initialise les chemins racine et cache miroir pour les sauvegardes .prev."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.temp_dir: str = os.path.realpath(temp_dir)
        self._is_within_allowed_roots = is_within_roots_fn
        self.encoding: str = encoding

    def _resolve_pair(self, rel_path: str) -> Optional[Tuple[str, str]]:
        """Résout et valide le couple (fichier_cible, sauvegarde_prev) sous base_dir."""
        clean_rel: str = str(rel_path or "").strip().replace("\\", "/").lstrip("/")
        if not clean_rel or clean_rel.startswith("/") or os.path.isabs(clean_rel):
            return None
        target_p: str = os.path.realpath(os.path.join(self.base_dir, clean_rel))
        prev_p: str = os.path.realpath(os.path.join(self.temp_dir, f"{clean_rel}.prev"))
        if not self._is_within_allowed_roots(target_p, [self.base_dir]):
            return None
        if not self._is_within_allowed_roots(prev_p, [self.temp_dir]):
            return None
        return target_p, prev_p

    def backup_before_overwrite(self, target_path: str) -> bool:
        """Copie le fichier existant vers .watch_clipboard/<chemin>.prev avant écrasement."""
        target_real: str = os.path.realpath(target_path)
        if not os.path.isfile(target_real):
            return False
        if not self._is_within_allowed_roots(target_real, [self.base_dir]):
            return False
        rel_path: str = os.path.relpath(target_real, self.base_dir).replace("\\", "/")
        pair = self._resolve_pair(rel_path)
        if pair is None:
            return False
        _, prev_p = pair
        os.makedirs(os.path.dirname(prev_p) or ".", exist_ok=True)
        shutil.copy2(target_real, prev_p)
        return True
    def has_prev_backup(self, rel_path: str) -> bool:
        """Indique si une sauvegarde .prev valide existe pour rel_path."""
        pair = self._resolve_pair(rel_path)
        return bool(pair and os.path.isfile(pair[1]))

    def build_unified_diff(self, rel_path: str, context_lines: int = 2) -> Tuple[bool, str, str]:
        """Génère le diff unifié entre la sauvegarde .prev et le fichier actuel."""
        pair = self._resolve_pair(rel_path)
        if pair is None:
            return False, "", "Chemin relatif non autorisé."
        target_p, prev_p = pair
        if not os.path.isfile(prev_p):
            return False, "", f"Aucune sauvegarde .prev trouvée pour '{rel_path}'."
        with open(prev_p, "r", encoding=self.encoding, errors="replace") as f_prev:
            old_lines: List[str] = f_prev.read().splitlines()
        cur_lines: List[str] = []
        if os.path.isfile(target_p):
            with open(target_p, "r", encoding=self.encoding, errors="replace") as f_cur:
                cur_lines = f_cur.read().splitlines()
        diff_lines: List[str] = list(
            difflib.unified_diff(
                old_lines,
                cur_lines,
                fromfile=f"a/{rel_path} (.prev)",
                tofile=f"b/{rel_path} (actuel)",
                n=context_lines,
                lineterm="",
            )
        )
        return True, ("\n".join(diff_lines) or "Aucune différence avec la sauvegarde .prev."), ""

    def restore_from_prev(self, rel_path: str, assembler: Any = None) -> Tuple[bool, str]:
        """Restaure la sauvegarde .prev sur disque et met à jour l'historique."""
        pair = self._resolve_pair(rel_path)
        if pair is None:
            return False, "Chemin relatif non autorisé."
        target_p, prev_p = pair
        if not os.path.isfile(prev_p):
            return False, f"Aucune sauvegarde .prev disponible pour '{rel_path}'."
        os.makedirs(os.path.dirname(target_p) or ".", exist_ok=True)
        shutil.copy2(prev_p, target_p)
        if assembler is not None:
            if hasattr(assembler, "_purge_file_cache"):
                assembler._purge_file_cache(rel_path)
            if getattr(assembler, "last_syntax_error", None) and assembler.last_syntax_error.get("file") == rel_path:
                assembler.last_syntax_error = None
            if hasattr(assembler, "_record_event"):
                assembler._record_event("RESTAURÉ", target_p)
        return True, f"Fichier '{rel_path}' restauré depuis .prev."

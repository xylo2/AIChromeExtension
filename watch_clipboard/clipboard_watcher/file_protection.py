# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Sauvegarde .prev, suppression sécurisée, verrouillage .staged et restauration."""

import difflib
import os
import shutil
from typing import Any, Callable, List, Optional, Set, Tuple
from clipboard_watcher.file_lock_manager import FileLockManager


class FileProtectionManager:
    """Gère les sauvegardes .prev, suppressions, verrous 🔒 et restaurations."""

    def __init__(
        self,
        base_dir: str,
        temp_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
        encoding: str = "utf-8",
    ) -> None:
        """Initialise les chemins racine, cache miroir et gestionnaire de verrous."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.temp_dir: str = os.path.realpath(temp_dir)
        self._is_within_allowed_roots = is_within_roots_fn
        self.encoding: str = encoding
        self.locks: FileLockManager = FileLockManager(
            self.base_dir, self.temp_dir, is_within_roots_fn, encoding=encoding
        )

    def _resolve_pair(self, rel_path: str) -> Optional[Tuple[str, str]]:
        """Résout et valide le couple (fichier_cible, sauvegarde_prev) sous base_dir."""
        clean_rel: str = FileLockManager.normalize_rel(rel_path)
        if not clean_rel or clean_rel.startswith("/") or os.path.isabs(clean_rel):
            return None
        target_p: str = os.path.realpath(os.path.join(self.base_dir, clean_rel))
        prev_p: str = os.path.realpath(
            os.path.join(self.temp_dir, f"{clean_rel}.prev")
        )
        if not self._is_within_allowed_roots(target_p, [self.base_dir]):
            return None
        if not self._is_within_allowed_roots(prev_p, [self.temp_dir]):
            return None
        return target_p, prev_p

    def is_locked(self, rel_path: str) -> bool:
        """Indique si rel_path est verrouillé manuellement."""
        return self.locks.is_locked(rel_path)

    def has_staged_content(self, rel_path: str) -> bool:
        """Indique si une mise à jour .staged est en attente pour rel_path."""
        return self.locks.has_staged_content(rel_path)

    def stage_content(self, rel_path: str, content: str) -> bool:
        """Stocke content dans .watch_clipboard/<chemin>.staged tant que verrouillé."""
        return self.locks.stage_content(rel_path, content)
    def load_locked_files(self) -> Set[str]:
        """Retourne l'ensemble des fichiers actuellement verrouillés."""
        return self.locks.load_locked_files()

    def filter_subjects(self, subjects: List[str], kind: str) -> List[str]:
        """Filtre les sujets uniques selon l'existence de .prev ou .staged."""
        pred = self.has_prev_backup if kind == "prev" else self.has_staged_content
        unique = dict.fromkeys(subjects)
        return [s for s in unique if s and pred(s)]

    def toggle_lock(
        self, rel_path: str, assembler: Any = None
    ) -> Tuple[bool, bool, str]:
        """Bascule le cadenas 🔒/🔓 et applique un éventuel .staged."""
        clean_rel: str = FileLockManager.normalize_rel(rel_path)
        pair = self.locks.resolve_pair(clean_rel)
        if pair is None:
            return False, False, "Chemin relatif non autorisé."
        target_p, staged_p = pair
        locked: Set[str] = self.locks.load_locked_files()
        if clean_rel not in locked:
            locked.add(clean_rel)
            self.locks.save_locked_files(locked)
            if assembler is not None and hasattr(assembler, "_record_event"):
                assembler._record_event("VERROUILLÉ", target_p, "verrou manuel 🔒")
            return True, True, f"Fichier '{clean_rel}' verrouillé 🔒."
        locked.discard(clean_rel)
        self.locks.save_locked_files(locked)
        if self.locks.apply_staged_if_present(
            target_p, staged_p, self.backup_before_overwrite, assembler
        ):
            msg = (
                f"Fichier '{clean_rel}' déverrouillé 🔓 "
                "et mis à jour (.staged appliqué)."
            )
            return True, False, msg
        if assembler is not None and hasattr(assembler, "_record_event"):
            assembler._record_event("DÉVERROUILLÉ", target_p, "verrou levé 🔓")
        return True, False, f"Fichier '{clean_rel}' déverrouillé 🔓."

    def backup_before_overwrite(self, target_path: str) -> bool:
        """Copie le fichier existant vers .watch_clipboard/<chemin>.prev."""
        target_real: str = os.path.realpath(target_path)
        if not os.path.isfile(target_real) or not self._is_within_allowed_roots(
            target_real, [self.base_dir]
        ):
            return False
        rel_path: str = os.path.relpath(target_real, self.base_dir).replace("\\", "/")
        pair = self._resolve_pair(rel_path)
        if pair is None:
            return False
        _, prev_p = pair
        os.makedirs(os.path.dirname(prev_p) or ".", exist_ok=True)
        shutil.copy2(target_real, prev_p)
        return True
    def delete_with_backup(self, target_path: str, assembler: Any = None) -> bool:
        """Sauvegarde dans .prev et supprime target_path (respecte le verrou 🔒)."""
        target_real: str = os.path.realpath(target_path)
        if not self._is_within_allowed_roots(target_real, [self.base_dir]):
            return False
        rel_path: str = os.path.relpath(target_real, self.base_dir).replace("\\", "/")
        if self.is_locked(rel_path):
            if assembler is not None and hasattr(assembler, "_record_event"):
                assembler._record_event(
                    "VERROUILLÉ", target_real, "suppression bloquée 🔒"
                )
            return False
        if not os.path.isfile(target_real):
            if assembler is not None and hasattr(assembler, "_record_event"):
                assembler._record_event("SUPPRIMÉ", target_real, "déjà absent")
            return True
        self.backup_before_overwrite(target_real)
        self.locks.clear_staged(rel_path)
        os.remove(target_real)
        if assembler is not None:
            if hasattr(assembler, "_purge_file_cache"):
                assembler._purge_file_cache(rel_path)
            if (
                getattr(assembler, "last_syntax_error", None)
                and assembler.last_syntax_error.get("file") == rel_path
            ):
                assembler.last_syntax_error = None
            if hasattr(assembler, "_record_event"):
                assembler._record_event("SUPPRIMÉ", target_real)
        return True

    def has_prev_backup(self, rel_path: str) -> bool:
        """Indique si une sauvegarde .prev valide existe pour rel_path."""
        pair = self._resolve_pair(rel_path)
        return bool(pair and os.path.isfile(pair[1]))

    def build_unified_diff(
        self, rel_path: str, context_lines: int = 2
    ) -> Tuple[bool, str, str]:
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
        return True, ("\n".join(diff_lines) or "Aucune différence avec .prev."), ""

    def restore_from_prev(
        self, rel_path: str, assembler: Any = None
    ) -> Tuple[bool, str]:
        """Restaure la sauvegarde .prev sur disque et met à jour l'historique."""
        pair = self._resolve_pair(rel_path)
        if pair is None:
            return False, "Chemin relatif non autorisé."
        target_p, prev_p = pair
        if not os.path.isfile(prev_p):
            return False, f"Aucune sauvegarde .prev disponible pour '{rel_path}'."
        self.locks.clear_staged(rel_path)
        os.makedirs(os.path.dirname(target_p) or ".", exist_ok=True)
        shutil.copy2(prev_p, target_p)
        if assembler is not None:
            if hasattr(assembler, "_purge_file_cache"):
                assembler._purge_file_cache(rel_path)
            if (
                getattr(assembler, "last_syntax_error", None)
                and assembler.last_syntax_error.get("file") == rel_path
            ):
                assembler.last_syntax_error = None
            if hasattr(assembler, "_record_event"):
                assembler._record_event("RESTAURÉ", target_p)
        return True, f"Fichier '{rel_path}' restauré depuis .prev."

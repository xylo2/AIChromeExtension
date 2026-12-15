# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
"""Verrouillage manuel persistant (locked.txt) et mise en attente .staged."""

import os
import tempfile
from typing import Any, Callable, List, Optional, Set, Tuple

def atomic_write_text(
    target_path: str,
    content: str,
    encoding: str = "utf-8",
    newline: str = "\n",
) -> None:
    """Écrit content dans un fichier temporaire adjacent puis os.replace."""
    parent_dir: str = os.path.dirname(os.path.abspath(target_path)) or "."
    os.makedirs(parent_dir, exist_ok=True)
    base_name: str = os.path.basename(target_path)
    fd, tmp_path = tempfile.mkstemp(
        prefix=f".{base_name}.", suffix=".tmp", dir=parent_dir
    )
    try:
        with os.fdopen(
            fd, "w", encoding=encoding, newline=newline
        ) as f_tmp:
            f_tmp.write(content)
            f_tmp.flush()
            os.fsync(f_tmp.fileno())
        os.replace(tmp_path, target_path)
    except Exception:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
        raise

class FileLockManager:
    """Gère le verrouillage manuel 🔒/🔓 et le stockage .staged."""

    def __init__(
        self,
        base_dir: str,
        temp_dir: str,
        is_within_roots_fn: Callable[[str, List[str]], bool],
        encoding: str = "utf-8",
    ) -> None:
        """Initialise les chemins racine, cache miroir et locked.txt."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.temp_dir: str = os.path.realpath(temp_dir)
        self._is_within_allowed_roots = is_within_roots_fn
        self.encoding: str = encoding
        self.lock_file_path: str = os.path.join(self.temp_dir, "locked.txt")

    @staticmethod
    def normalize_rel(rel_path: str) -> str:
        """Normalise un chemin relatif en format POSIX."""
        return str(rel_path or "").strip().replace("\\", "/").lstrip("/")

    def resolve_pair(self, rel_path: str) -> Optional[Tuple[str, str]]:
        """Résout et valide le couple (fichier_cible, fichier_staged)."""
        clean_rel: str = self.normalize_rel(rel_path)
        if not clean_rel or clean_rel.startswith("/") or os.path.isabs(clean_rel):
            return None
        target_p: str = os.path.realpath(os.path.join(self.base_dir, clean_rel))
        staged_p: str = os.path.realpath(
            os.path.join(self.temp_dir, f"{clean_rel}.staged")
        )
        if not self._is_within_allowed_roots(target_p, [self.base_dir]):
            return None
        if not self._is_within_allowed_roots(staged_p, [self.temp_dir]):
            return None
        return target_p, staged_p

    def load_locked_files(self) -> Set[str]:
        """Lit l'ensemble des chemins verrouillés depuis locked.txt."""
        if not os.path.isfile(self.lock_file_path):
            return set()
        locked: Set[str] = set()
        try:
            with open(self.lock_file_path, "r", encoding="utf-8") as f_lock:
                for line in f_lock:
                    norm: str = self.normalize_rel(line)
                    if norm:
                        locked.add(norm)
            return locked
        except OSError:
            return set()
    def save_locked_files(self, locked: Set[str]) -> None:
        """Persiste la liste triée des fichiers verrouillés de façon atomique."""
        valid_items: List[str] = []
        for path_item in locked:
            if self.resolve_pair(path_item) is not None:
                valid_items.append(path_item)
        clean_items: List[str] = sorted(valid_items)
        if not clean_items:
            if os.path.isfile(self.lock_file_path):
                os.remove(self.lock_file_path)
            return
        atomic_write_text(
            self.lock_file_path, "\n".join(clean_items) + "\n", encoding="utf-8"
        )

    def is_locked(self, rel_path: str) -> bool:
        """Indique si rel_path est actuellement verrouillé manuellement."""
        clean_rel: str = self.normalize_rel(rel_path)
        return bool(clean_rel and clean_rel in self.load_locked_files())

    def has_staged_content(self, rel_path: str) -> bool:
        """Indique si un fichier .staged existe pour rel_path."""
        pair = self.resolve_pair(rel_path)
        return bool(pair and os.path.isfile(pair[1]))

    def stage_content(self, rel_path: str, content: str) -> bool:
        """Écrit le contenu reçu dans .staged de façon atomique."""
        pair = self.resolve_pair(rel_path)
        if pair is None:
            return False
        _, staged_p = pair
        atomic_write_text(staged_p, content, encoding=self.encoding)
        return True

    def clear_staged(self, rel_path: str) -> None:
        """Supprime un éventuel fichier .staged résiduel."""
        pair = self.resolve_pair(rel_path)
        if pair and os.path.isfile(pair[1]):
            os.remove(pair[1])

    def apply_staged_if_present(
        self,
        target_p: str,
        staged_p: str,
        backup_fn: Callable[[str], bool],
        assembler: Any,
    ) -> bool:
        """Applique sur disque un fichier .staged au déverrouillage."""
        if not os.path.isfile(staged_p):
            return False
        with open(staged_p, "r", encoding=self.encoding, errors="replace") as f_stg:
            staged_code: str = f_stg.read()
        backup_fn(target_p)
        atomic_write_text(target_p, staged_code, encoding=self.encoding)
        os.remove(staged_p)
        if assembler is not None and hasattr(assembler, "_verify_written_syntax"):
            assembler._verify_written_syntax(
                target_p, ok_tag="OK", ok_detail="déverrouillé 🔓"
            )
        return True

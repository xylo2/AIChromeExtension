# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Validation et résolution sécurisée des chemins cibles et du cache miroir.

"""Module assembler_paths.py."""
import os
from typing import List
from clipboard_watcher.project_resolver import validate_workspace_rel_path


class PathValidator:
    """Valide et résout les chemins relatifs sous base_dir et temp_dir."""

    def __init__(
        self, base_dir: str, temp_dir: str, error_cls: type[ValueError]
    ) -> None:
        """Initialise les racines base_dir, temp_dir et la classe d'exception."""
        self.base_dir: str = os.path.realpath(base_dir)
        self.temp_dir: str = os.path.realpath(temp_dir)
        self._error_cls = error_cls

    @staticmethod
    def is_within_dir(candidate: str, roots: List[str]) -> bool:
        """Vérifie qu'un chemin résolu reste strictement sous l'une des racines."""
        cand_norm: str = os.path.normcase(os.path.realpath(candidate))
        for root in roots:
            root_norm: str = os.path.normcase(os.path.realpath(root))
            try:
                is_sub: bool = (
                    os.path.commonpath([root_norm, cand_norm]) == root_norm
                )
                if is_sub and cand_norm != root_norm:
                    return True
            except ValueError:
                continue
        return False

    def strip_redundant_base_prefix(self, rel_clean: str) -> str:
        """Retire le préfixe redondant du dossier racine en tête de chemin."""
        base_name: str = os.path.basename(self.base_dir)
        prefix: str = f"{base_name}/"
        if base_name and rel_clean.lower().startswith(prefix.lower()):
            return rel_clean[len(prefix):] or rel_clean
        return rel_clean
    def safe_join(self, root_dir: str, rel_path: str) -> str:
        """Résout un chemin relatif sous root_dir après validation."""
        raw_clean: str = rel_path.strip().replace(chr(92), "/")
        if not raw_clean or raw_clean.startswith("/") or os.path.isabs(raw_clean):
            raise self._error_cls(f"Chemin interdit (absolu ou vide) : '{rel_path}'")
        raw_clean = validate_workspace_rel_path(
            self.base_dir,
            self.strip_redundant_base_prefix(raw_clean),
            self._error_cls,
        )
        candidate: str = os.path.realpath(os.path.join(root_dir, raw_clean))
        try:
            common: str = os.path.commonpath([root_dir, candidate])
        except ValueError as exc:
            raise self._error_cls(f"Lecteur incompatible pour '{rel_path}'") from exc
        if common != root_dir or candidate == root_dir:
            raise self._error_cls(
                f"Tentative de traversée de répertoire bloquée : '{rel_path}'"
            )
        return candidate

    def resolve_target(self, rel_path: str) -> str:
        """Résout et valide le chemin de destination final sous base_dir."""
        return self.safe_join(self.base_dir, rel_path)

    def resolve_temp(self, rel_path: str) -> str:
        """Résout et valide le chemin du fragment dans le cache miroir."""
        candidate: str = self.safe_join(self.temp_dir, rel_path)
        if os.path.dirname(candidate) == self.base_dir:
            raise self._error_cls(
                f"Le cache partiel doit résider dans {self.temp_dir}"
            )
        return candidate

# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Résolution sécurisée du projet actif et validation des chemins du workspace.

"""Module project_resolver.py."""
import os
from typing import Callable, List, Set

IGNORED_WORKSPACE_DIRS: Set[str] = {
    ".git",
    ".venv",
    "venv",
    "env",
    "__pycache__",
    "node_modules",
    ".watch_clipboard",
    ".watch_clipboard_runtime",
    ".native_host",
    ".idea",
    ".vscode",
    "build",
    "dist",
    "htmlcov",
    "cache",
}
REPO_SUBMODULES: Set[str] = {"chromeai", "watch_clipboard", "export"}


def is_standalone_repo_root(base_dir: str) -> bool:
    """Indique si base_dir est la racine d'un dépôt autonome."""
    base_real: str = os.path.realpath(base_dir)
    if not os.path.isdir(base_real):
        return False
    if os.path.isfile(os.path.join(base_real, "pyproject.toml")):
        return True
    try:
        entries_low: Set[str] = {
            name.lower()
            for name in os.listdir(base_real)
            if os.path.isdir(os.path.join(base_real, name))
        }
    except OSError:
        return False
    return len(entries_low.intersection(REPO_SUBMODULES)) >= 2
def resolve_project_dir(
    base_dir: str,
    project: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> str:
    """Résout le chemin réel du sous-dossier projet sous base_dir."""
    base_real: str = os.path.realpath(base_dir)
    clean_proj: str = (project or "").strip().replace("\\", "/").strip("/")
    if (
        not clean_proj
        or clean_proj == "."
        or clean_proj.startswith("/")
        or os.path.isabs(clean_proj)
    ):
        return base_real
    candidate: str = os.path.realpath(os.path.join(base_real, clean_proj))
    if is_within_roots_fn(candidate, [base_real]) and os.path.isdir(candidate):
        return candidate
    return base_real


def list_workspace_projects(base_dir: str) -> List[str]:
    """Retourne les sous-dossiers projets du workspace."""
    base_real: str = os.path.realpath(base_dir)
    if not os.path.isdir(base_real):
        return []
    projects: List[str] = []
    try:
        for entry in os.listdir(base_real):
            if (
                entry in IGNORED_WORKSPACE_DIRS
                or entry.startswith(".")
                or entry.endswith(".egg-info")
            ):
                continue
            if os.path.isdir(os.path.join(base_real, entry)):
                projects.append(entry)
    except OSError:
        return []
    return sorted(projects, key=str.lower)


def validate_workspace_rel_path(
    base_dir: str, rel_clean: str, error_cls: type[ValueError]
) -> str:
    """Vérifie que rel_clean débute par un dossier projet existant."""
    parts: List[str] = [p for p in rel_clean.split("/") if p]
    known_projects: List[str] = list_workspace_projects(base_dir)
    base_name_low: str = os.path.basename(os.path.realpath(base_dir)).lower()
    if (
        not known_projects
        or base_name_low == "tools"
        or is_standalone_repo_root(base_dir)
    ):
        return rel_clean
    known_low: Set[str] = {p.lower() for p in known_projects}
    if len(parts) >= 2 and parts[0].lower() in known_low:
        return rel_clean
    if len(parts) >= 2 and parts[0] not in (".", ".."):
        allowed_str: str = ", ".join(known_projects)
        raise error_cls(
            f"Répertoire racine '{parts[0]}' absent du workspace "
            f"(attendus : {allowed_str}) pour '{rel_clean}'"
        )
    raise error_cls(
        f"Chemin sans dossier projet racine du workspace : '{rel_clean}'"
    )

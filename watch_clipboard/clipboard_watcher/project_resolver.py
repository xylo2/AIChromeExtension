# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Utilisateur_A
# Résolution sécurisée du projet actif et listage des projets du workspace.

"""Module project_resolver.py."""
import os
from typing import Callable, List, Set

IGNORED_WORKSPACE_DIRS: Set[str] = {
    ".git", ".venv", "venv", "env", "__pycache__", "node_modules",
    ".watch_clipboard", ".watch_clipboard_runtime", ".native_host",
    ".idea", ".vscode", "build", "dist", "htmlcov", "cache",
}


def resolve_project_dir(
    base_dir: str,
    project: str,
    is_within_roots_fn: Callable[[str, List[str]], bool],
) -> str:
    """Résout le chemin réel du sous-dossier projet sous base_dir (ou base_dir si vide)."""
    base_real: str = os.path.realpath(base_dir)
    clean_proj: str = (project or "").strip().replace("\\", "/").strip("/")
    if not clean_proj or clean_proj == ".":
        return base_real
    if clean_proj.startswith("/") or os.path.isabs(clean_proj):
        return base_real
    candidate: str = os.path.realpath(os.path.join(base_real, clean_proj))
    if is_within_roots_fn(candidate, [base_real]) and os.path.isdir(candidate):
        return candidate
    return base_real


def list_workspace_projects(base_dir: str) -> List[str]:
    """Retourne les sous-dossiers projets du workspace en conservant tools."""
    base_real: str = os.path.realpath(base_dir)
    if not os.path.isdir(base_real):
        return []
    projects: List[str] = []
    try:
        for entry in os.listdir(base_real):
            if entry in IGNORED_WORKSPACE_DIRS or entry.startswith("."):
                continue
            if entry.endswith(".egg-info"):
                continue
            if os.path.isdir(os.path.join(base_real, entry)):
                projects.append(entry)
    except OSError:
        return []
    return sorted(projects, key=str.lower)
